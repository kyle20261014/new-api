package service

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/constant"
	"github.com/QuantumNous/new-api/dto"
	"github.com/QuantumNous/new-api/internal/mowan/smartrouting"
	"github.com/QuantumNous/new-api/model"
	"github.com/QuantumNous/new-api/relaykit/types"
	"github.com/QuantumNous/new-api/setting"
	"github.com/QuantumNous/new-api/setting/operation_setting"
	"github.com/QuantumNous/new-api/setting/ratio_setting"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"gorm.io/gorm"
)

func setupRoutingPlanTest(t *testing.T) (*gorm.DB, func() *gin.Context) {
	t.Helper()
	db := setupChannelSelectAutoGroupsTest(t)
	require.NoError(t, db.AutoMigrate(&model.User{}, &model.Token{}, &model.TokenRouting{}))
	require.NoError(t, model.MigrateRoutingMetrics(db))
	require.NoError(t, db.Create(&model.User{Id: 101, Username: "routing-user", Status: common.UserStatusEnabled, Group: "default"}).Error)
	require.NoError(t, db.Create(&model.Token{Id: 102, UserId: 101, Key: "routing-token", Status: common.TokenStatusEnabled, ExpiredTime: -1, UnlimitedQuota: true}).Error)
	row := &model.TokenRouting{TokenID: 102, SchemaVersion: 1, Mode: "smart", Version: 1, PolicyJSON: `{"schema_version":1,"mode":"smart","strategy":"custom","models":{"routing-test":{"strategy":"manual","groups":["vip","default"]}}}`}
	require.NoError(t, db.Create(row).Error)
	common.RetryTimes = 5
	return db, func() *gin.Context {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", nil)
		c.Set("id", 101)
		c.Set("token_id", 102)
		c.Set(smartrouting.ContextKey, row)
		common.SetContextKey(c, constant.ContextKeyUserGroup, "default")
		return c
	}
}

func selectAndPrepareRoutingTest(t *testing.T, c *gin.Context) (*model.Channel, string) {
	t.Helper()
	ch, g, err := SelectChannelForRequest(c, "routing-test", &RetryParam{Ctx: c, ModelName: "routing-test"})
	require.Nil(t, err)
	require.NotNil(t, ch)
	c.Set("channel_id", ch.Id)
	common.SetContextKey(c, constant.ContextKeyChannelKey, ch.Key)
	return ch, g
}

func TestRoutingDynamicCandidatesFollowGrantsAndExclusions(t *testing.T) {
	for _, strategy := range []string{"balanced", "price", "speed", "success"} {
		t.Run(strategy, func(t *testing.T) {
			db, ctx := setupRoutingPlanTest(t)
			require.NoError(t, db.AutoMigrate(&model.Option{}, &model.Model{}, &model.Vendor{}))
			model.InvalidatePricingCache()
			t.Cleanup(model.InvalidatePricingCache)
			createChannelSelectAutoGroupsChannel(t, db, 3801, "all", "gpt-4o")
			model.InitChannelCache()
			policy := smartrouting.Policy{SchemaVersion: 1, Mode: "smart", Strategy: strategy, ExcludedGroups: []string{"default", "vip"}}
			save := func() {
				encoded, err := common.Marshal(policy)
				require.NoError(t, err)
				require.NoError(t, db.Model(&model.TokenRouting{}).Where("token_id = ?", 102).Update("policy_json", string(encoded)).Error)
			}
			selectGroup := func(want string) {
				channel, group, err := SelectChannelForRequest(ctx(), "gpt-4o", &RetryParam{})
				require.Nil(t, err)
				require.Equal(t, want, group)
				require.Equal(t, 3801, channel.Id)
			}
			reject := func(reason string) {
				channel, _, err := SelectChannelForRequest(ctx(), "gpt-4o", &RetryParam{})
				require.Nil(t, channel)
				require.NotNil(t, err)
				require.Equal(t, reason, err.Message)
			}
			save()
			reject("routing_no_candidate")
			require.NoError(t, ratio_setting.UpdateGroupRatioByJSONString(`{"default":1,"vip":2,"audit":3}`))
			require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default","vip":"VIP","audit":"New grant"}`))
			selectGroup("audit")
			policy.ExcludedModelGroups = map[string][]string{"gpt-4o": {"audit"}}
			save()
			reject("routing_no_candidate")
			policy.ExcludedModelGroups = nil
			policy.ExcludedModels = []string{"gpt-4o"}
			save()
			reject("routing_model_forbidden")
			policy.ExcludedModels = nil
			save()
			selectGroup("audit")
			require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default","vip":"VIP"}`))
			reject("routing_no_candidate")
		})
	}
}

func TestRoutingPlanInitialRetryDedupAndFiniteExhaustion(t *testing.T) {
	for _, memory := range []bool{false, true} {
		t.Run(fmt.Sprint(memory), func(t *testing.T) {
			db, newContext := setupRoutingPlanTest(t)
			common.MemoryCacheEnabled = memory
			createChannelSelectAutoGroupsChannel(t, db, 3101, "vip", "routing-test")
			createChannelSelectAutoGroupsChannel(t, db, 3102, "vip", "routing-test")
			createChannelSelectAutoGroupsChannel(t, db, 3103, "default", "routing-test")
			require.NoError(t, db.Create(&model.Ability{Group: "default", Model: "routing-test", ChannelId: 3101, Enabled: true, Weight: 100}).Error)
			model.InitChannelCache()
			c := newContext()
			seen := map[int]bool{}
			for i := 0; i < 3; i++ {
				ch, g := selectAndPrepareRoutingTest(t, c)
				require.False(t, seen[ch.Id])
				seen[ch.Id] = true
				if i < 2 {
					require.Equal(t, "vip", g)
				} else {
					require.Equal(t, "default", g)
				}
				require.NoError(t, BeginRoutingSend(c))
				require.NoError(t, BeginRoutingSend(c))
				require.Equal(t, i+1, RoutingPlanFor(c).Sent)
			}
			_, _, err := SelectChannelForRequest(c, "routing-test", &RetryParam{Ctx: c})
			require.NotNil(t, err)
			require.Equal(t, "routing_channels_exhausted", err.Message)
			require.Equal(t, 3, RoutingPlanFor(c).Sent)
		})
	}
}

func TestRoutingGroupOfflinePreferenceDoesNotLeakAndRespectsHardGates(t *testing.T) {
	for _, condition := range []string{"independent", "occupied", "disabled", "revoked"} {
		t.Run(condition, func(t *testing.T) {
			db, newContext := setupRoutingPlanTest(t)
			createChannelSelectAutoGroupsChannel(t, db, 3981, "default", "routing-test")
			createChannelSelectAutoGroupsChannel(t, db, 3982, "vip", "routing-test")
			require.NoError(t, db.Model(&model.TokenRouting{}).Where("token_id = ?", 102).Update("policy_json", `{"schema_version":1,"mode":"smart","strategy":"custom","models":{"routing-test":{"strategy":"manual","groups":["default","vip"],"try_soft_offline_groups":["vip"]}}}`).Error)
			store := model.RoutingMetricsStore{DB: db}
			key := model.RoutingMetricKey{ClientModel: "routing-test", BusinessGroup: "vip", ProtocolClass: "sync", ProviderKey: "builtin:1:v1", OperationKey: "chat"}
			for _, group := range []string{"default", "vip"} {
				k := key
				k.BusinessGroup = group
				for _, id := range []string{"one", "two", "three"} {
					_, err := store.ApplyHealthEvent(model.RoutingHealthInput{Key: k, Stage: model.RoutingStageAttempt, EventID: group + id, Outcome: "failure", Sent: true}, time.Time{})
					require.NoError(t, err)
				}
			}
			switch condition {
			case "occupied":
				_, claimed, err := store.ClaimProbeExplicit(key, model.RoutingStageAttempt, "another-owner", time.Time{})
				require.NoError(t, err)
				require.True(t, claimed)
			case "disabled":
				require.NoError(t, db.Model(&model.Channel{}).Where("id = ?", 3982).Update("status", common.ChannelStatusManuallyDisabled).Error)
			case "revoked":
				require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
			}
			model.InitChannelCache()
			c := newContext()
			channel, group, err := SelectChannelForRequest(c, "routing-test", &RetryParam{})
			if condition != "independent" {
				require.Nil(t, channel)
				require.NotNil(t, err)
				return
			}
			require.Nil(t, err)
			require.Equal(t, "vip", group)
			require.Equal(t, 3982, channel.Id)
			c.Set("channel_id", channel.Id)
			common.SetContextKey(c, constant.ContextKeyChannelKey, channel.Key)
			require.NoError(t, BeginRoutingSend(c))
			view, readErr := store.ReadHealth(key, model.RoutingStageAttempt, 0, time.Time{})
			require.NoError(t, readErr)
			require.Equal(t, model.RoutingHealthHalfOpen, view.Health.State)
		})
	}
}

func TestRoutingPlanBudgetAndAuthoritySurviveConfigurationVersion(t *testing.T) {
	db, newContext := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 3201, "vip", "routing-test")
	createChannelSelectAutoGroupsChannel(t, db, 3202, "default", "routing-test")
	model.InitChannelCache()
	common.RetryTimes = 0
	c := newContext()
	_, g := selectAndPrepareRoutingTest(t, c)
	require.Equal(t, "vip", g)
	deadline := RoutingPlanFor(c).Deadline
	require.NoError(t, BeginRoutingSend(c))
	require.NoError(t, db.Model(&model.TokenRouting{}).Where("token_id = ?", 102).Updates(map[string]any{"version": 2, "policy_json": `{"schema_version":1,"mode":"smart","strategy":"custom","models":{"routing-test":{"strategy":"manual","groups":["default"]}}}`}).Error)
	_, _, err := SelectChannelForRequest(c, "routing-test", &RetryParam{Ctx: c})
	require.NotNil(t, err)
	require.Equal(t, "attempt_budget_exhausted", err.Message)
	require.Equal(t, deadline, RoutingPlanFor(c).Deadline)
	common.RetryTimes = 5
	fresh := newContext()
	_, g = selectAndPrepareRoutingTest(t, fresh)
	require.Equal(t, "default", g)
	require.NoError(t, db.Model(&model.Token{}).Where("id = ?", 102).Update("status", common.TokenStatusDisabled).Error)
	require.Error(t, BeginRoutingSend(fresh))
	require.Zero(t, RoutingPlanFor(fresh).Sent)
}

func TestRoutingAffinityPrecedesManualAndStrictCannotChangeBillingGroup(t *testing.T) {
	db, newContext := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 3301, "vip", "routing-test")
	createChannelSelectAutoGroupsChannel(t, db, 3302, "default", "routing-test")
	model.InitChannelCache()
	setting := operation_setting.GetChannelAffinitySetting()
	old := *setting
	t.Cleanup(func() { *setting = old })
	*setting = operation_setting.ChannelAffinitySetting{Enabled: true, SwitchOnSuccess: true, DefaultTTLSeconds: 60, Rules: []operation_setting.ChannelAffinityRule{{Name: t.Name(), ModelRegex: []string{"routing-test"}, SessionMode: "prefer", KeySources: []operation_setting.ChannelAffinityKeySource{{Type: "request_header", Key: "Session-Id"}}}}}
	ctx := func() *gin.Context { c := newContext(); c.Request.Header.Set("Session-Id", t.Name()); return c }
	seed := ctx()
	GetPreferredChannelByAffinity(seed, "routing-test", "smart")
	key, _, ok := getChannelAffinityContext(seed)
	require.True(t, ok)
	require.NoError(t, getSmartAffinityCache().SetWithTTL(key, routingBinding{"default", 3302}, time.Minute))
	c := ctx()
	ch, g := selectAndPrepareRoutingTest(t, c)
	require.Equal(t, 3302, ch.Id)
	require.Equal(t, "default", g)
	setting.Rules[0].SessionMode = "strict"
	require.NoError(t, db.Model(&model.TokenRouting{}).Where("token_id = ?", 102).Update("policy_json", `{"schema_version":1,"mode":"smart","strategy":"custom","models":{"routing-test":{"strategy":"manual","groups":["vip"]}}}`).Error)
	_, _, err := SelectChannelForRequest(ctx(), "routing-test", &RetryParam{})
	require.NotNil(t, err)
	require.Equal(t, "strict_session_binding_unavailable", err.Message)
	require.NoError(t, getSmartAffinityCache().SetWithTTL(key, routingBinding{"default", 3302}, time.Nanosecond))
	time.Sleep(time.Millisecond)
	ch, g = selectAndPrepareRoutingTest(t, ctx())
	require.Equal(t, 3301, ch.Id)
	require.Equal(t, "vip", g)
}

func TestRoutingAffinityModesRevalidateBindingAndRecordOnlySuccess(t *testing.T) {
	for _, mode := range []string{"off", "prefer", "strict"} {
		for _, change := range []string{"none", "revoked", "policy_removed", "disabled", "soft_offline", "soft_allowed"} {
			t.Run(mode+"/"+change, func(t *testing.T) {
				db, newContext := setupRoutingPlanTest(t)
				createChannelSelectAutoGroupsChannel(t, db, 3901, "default", "routing-test")
				createChannelSelectAutoGroupsChannel(t, db, 3902, "vip", "routing-test")
				model.InitChannelCache()
				policy := smartrouting.Policy{SchemaVersion: 1, Mode: "smart", Strategy: "custom", Models: map[string]smartrouting.ModelPolicy{"routing-test": {Strategy: "manual", Groups: []string{"default", "vip"}}}}
				if change == "soft_allowed" {
					mp := policy.Models["routing-test"]
					mp.TrySoftOfflineGroups = []string{"vip"}
					policy.Models["routing-test"] = mp
				}
				if change == "policy_removed" {
					policy.Models["routing-test"] = smartrouting.ModelPolicy{Strategy: "manual", Groups: []string{"default"}}
				}
				encoded, err := common.Marshal(policy)
				require.NoError(t, err)
				require.NoError(t, db.Model(&model.TokenRouting{}).Where("token_id = ?", 102).Updates(map[string]any{"version": 2, "policy_json": string(encoded)}).Error)
				affinity := operation_setting.GetChannelAffinitySetting()
				old := *affinity
				t.Cleanup(func() { *affinity = old })
				*affinity = operation_setting.ChannelAffinitySetting{Enabled: true, SwitchOnSuccess: true, DefaultTTLSeconds: 60, Rules: []operation_setting.ChannelAffinityRule{{Name: t.Name(), ModelRegex: []string{"routing-test"}, SessionMode: mode, KeySources: []operation_setting.ChannelAffinityKeySource{{Type: "request_header", Key: "Session-Id"}}}}}
				ctx := func() *gin.Context {
					c := newContext()
					c.Request.Header.Set("Session-Id", t.Name())
					return c
				}
				seed := ctx()
				GetPreferredChannelByAffinity(seed, "routing-test", "smart")
				key, _, ok := getChannelAffinityContext(seed)
				require.True(t, ok)
				cache := getSmartAffinityCache()
				t.Cleanup(func() { _, _ = cache.DeleteMany([]string{key}) })
				require.NoError(t, cache.SetWithTTL(key, routingBinding{"vip", 3902}, time.Minute))
				switch change {
				case "revoked":
					require.NoError(t, setting.UpdateUserUsableGroupsByJSONString(`{"default":"Default"}`))
				case "disabled":
					require.NoError(t, db.Model(&model.Channel{}).Where("id = ?", 3902).Update("status", common.ChannelStatusManuallyDisabled).Error)
				case "soft_offline", "soft_allowed":
					store := model.RoutingMetricsStore{DB: db}
					k := model.RoutingMetricKey{ClientModel: "routing-test", BusinessGroup: "vip", ProtocolClass: "sync", ProviderKey: "builtin:1:v1", OperationKey: "chat"}
					for _, id := range []string{"one", "two", "three"} {
						_, err := store.ApplyHealthEvent(model.RoutingHealthInput{Key: k, Stage: model.RoutingStageAttempt, EventID: id, Outcome: "failure", Sent: true}, time.Time{})
						require.NoError(t, err)
					}
				}
				c := ctx()
				channel, group, selectErr := SelectChannelForRequest(c, "routing-test", &RetryParam{})
				valid := change == "none" || change == "soft_allowed"
				if mode == "strict" && !valid {
					require.Nil(t, channel)
					require.NotNil(t, selectErr)
					require.Equal(t, "strict_session_binding_unavailable", selectErr.Message)
					return
				}
				require.Nil(t, selectErr)
				want := "default"
				if mode != "off" && valid {
					want = "vip"
				}
				require.Equal(t, want, group)
				if change != "none" || mode == "off" {
					return
				}
				c.Set("channel_id", channel.Id)
				common.SetContextKey(c, constant.ContextKeyChannelKey, channel.Key)
				require.NoError(t, BeginRoutingSend(c))
				next, group, retryErr := SelectChannelForRequest(c, "routing-test", &RetryParam{})
				if mode == "strict" {
					require.Nil(t, next)
					require.NotNil(t, retryErr)
					require.Equal(t, "strict_session_binding_unavailable", retryErr.Message)
					return
				}
				require.Nil(t, retryErr)
				require.Equal(t, "default", group)
				c.Set("channel_id", next.Id)
				RecordChannelAffinity(c, next.Id)
				binding, found, err := cache.Get(key)
				require.NoError(t, err)
				require.True(t, found)
				require.Equal(t, routingBinding{"vip", 3902}, binding, "a failed fallback cannot replace the binding")
				MarkRequestPolicySuccess(c, nil)
				RecordChannelAffinity(c, next.Id)
				binding, found, err = cache.Get(key)
				require.NoError(t, err)
				require.True(t, found)
				require.Equal(t, routingBinding{"default", 3901}, binding)
			})
		}
	}
}

func TestRoutingSafetyBarriersAreMonotonicAndLegacyUnchanged(t *testing.T) {
	_, newContext := setupRoutingPlanTest(t)
	for _, reason := range []string{"submission_accepted", "submission_unknown", "upstream_websocket_connected"} {
		c := newContext()
		MarkRoutingBarrier(c, reason)
		MarkRoutingBarrier(c, "later")
		require.Equal(t, reason, RoutingRetryBarrier(c))
		require.False(t, ShouldRetryRelayError(c, types.NewError(errors.New("upstream"), types.ErrorCodeDoRequestFailed), 4))
	}
	c := newContext()
	_, _ = c.Writer.Write([]byte("heartbeat"))
	require.Equal(t, "response_started", RoutingRetryBarrier(c))
	legacy, _ := gin.CreateTestContext(httptest.NewRecorder())
	require.NoError(t, BeginRoutingSend(legacy))
	require.Nil(t, RoutingPlanFor(legacy))
}

func TestRoutingPlanPriorityAndAllAbilityStayFinite(t *testing.T) {
	for _, memory := range []bool{false, true} {
		t.Run(fmt.Sprint(memory), func(t *testing.T) {
			db, ctx := setupRoutingPlanTest(t)
			common.MemoryCacheEnabled = memory
			createChannelSelectAutoGroupsChannel(t, db, 3401, "all", "routing-test")
			createChannelSelectAutoGroupsChannel(t, db, 3402, "vip", "routing-test")
			require.NoError(t, db.Model(&model.Channel{}).Where("id = ?", 3401).Update("priority", 20).Error)
			require.NoError(t, db.Model(&model.Ability{}).Where("channel_id = ?", 3401).Update("priority", 20).Error)
			model.InitChannelCache()
			c := ctx()
			for _, id := range []int{3401, 3402} {
				ch, g := selectAndPrepareRoutingTest(t, c)
				require.Equal(t, id, ch.Id)
				require.Equal(t, "vip", g)
				require.NoError(t, BeginRoutingSend(c))
			}
			_, _, err := SelectChannelForRequest(c, "routing-test", &RetryParam{Ctx: c})
			require.NotNil(t, err)
			require.Equal(t, "routing_channels_exhausted", err.Message)
		})
	}
}

func TestRoutingOriginPreservesGroupAndOnlyRotatesUnsentKeys(t *testing.T) {
	db, ctx := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 3501, "default", "routing-test")
	channel, err := model.GetChannelById(3501, true)
	require.NoError(t, err)
	channel.Key = "first\nsecond"
	channel.ChannelInfo = model.ChannelInfo{IsMultiKey: true, MultiKeyStatusList: map[int]int{0: common.ChannelStatusEnabled, 1: common.ChannelStatusEnabled}}
	require.NoError(t, db.Save(channel).Error)
	model.InitChannelCache()
	c := ctx()
	require.NoError(t, BindRoutingOrigin(c, "routing-test", "default", 3501))
	for i, want := range []string{"first", "second"} {
		ch, g := selectAndPrepareRoutingTest(t, c)
		require.Equal(t, "default", g)
		key, index, e := RoutingChannelKey(c, ch, "first", 0)
		require.NoError(t, e)
		require.Equal(t, want, key)
		common.SetContextKey(c, constant.ContextKeyChannelKey, key)
		common.SetContextKey(c, constant.ContextKeyChannelMultiKeyIndex, index)
		require.NoError(t, BeginRoutingSend(c))
		require.Equal(t, i+1, RoutingPlanFor(c).Sent)
	}
	ch, _ := selectAndPrepareRoutingTest(t, c)
	_, _, err = RoutingChannelKey(c, ch, "first", 0)
	require.EqualError(t, err, "origin_task_keys_exhausted")
	outside := ctx()
	GetChannelConstraints(outside).AddPin(dto.ChannelPin{ChannelId: 999, Source: dto.PinSourceToken, Rank: dto.PinRankToken})
	require.EqualError(t, BindRoutingOrigin(outside, "routing-test", "default", 3501), "origin_task_channel_conflict")
}

func TestRoutingPolicyReloadAndFinalFiltersCannotEscapeKeyCandidates(t *testing.T) {
	db, ctx := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 3601, "vip", "routing-test")
	createChannelSelectAutoGroupsChannel(t, db, 3602, "default", "routing-test")
	model.InitChannelCache()
	c := ctx()
	_, g := selectAndPrepareRoutingTest(t, c)
	require.Equal(t, "vip", g)
	p := RoutingPlanFor(c)
	budget, deadline := p.Budget, p.Deadline
	require.NoError(t, db.Model(&model.TokenRouting{}).Where("token_id = ?", 102).Updates(map[string]any{"version": 2, "policy_json": `{"schema_version":1,"mode":"smart","strategy":"custom","models":{"routing-test":{"strategy":"manual","groups":["default"]}}}`}).Error)
	_, g = selectAndPrepareRoutingTest(t, c)
	require.Equal(t, "default", g)
	require.Equal(t, budget, p.Budget)
	require.Equal(t, deadline, p.Deadline)
	require.NoError(t, db.Model(&model.Ability{}).Where("channel_id = ?", 3602).Update("enabled", false).Error)
	require.ErrorContains(t, BeginRoutingSend(c), "routing_ability_unavailable")
	require.Zero(t, p.Sent)
	pinned := ctx()
	GetChannelConstraints(pinned).AddPin(dto.ChannelPin{ChannelId: 3601, Source: dto.PinSourceToken, Rank: dto.PinRankToken})
	_, _, e := SelectChannelForRequest(pinned, "routing-test", &RetryParam{Ctx: pinned})
	require.NotNil(t, e)
	require.Equal(t, "pinned_channel_unavailable", e.Message)
}

func TestRoutingFirstDataExcludesControlFrames(t *testing.T) {
	for _, data := range []string{`: PING`, `[DONE]`, `{"choices":[{"delta":{"role":"assistant","content":""}}]}`, `{"usage":{"completion_tokens":3}}`, `{"type":"response.created"}`, `{"type":"session.updated"}`, `{"type":"content_block_start","content_block":{"type":"text","text":""}}`} {
		require.False(t, routingStreamHasOutput(data), data)
	}
	for _, data := range []string{`{"choices":[{"delta":{"content":"hi"}}]}`, `{"choices":[{"delta":{"reasoning_content":"think"}}]}`, `{"choices":[{"delta":{"tool_calls":[{"function":{"arguments":"{"}}]}}]}`, `{"type":"response.output_text.delta","delta":"hi"}`, `{"type":"response.audio.delta","delta":"YQ=="}`, `{"type":"content_block_delta","delta":{"type":"text_delta","text":"hi"}}`, `{"candidates":[{"content":{"parts":[{"text":"hi"}]}}]}`} {
		require.True(t, routingStreamHasOutput(data), data)
	}
}

func TestRoutingPolicyChangeAtSendRebuildsWithoutSendingOrResettingBudget(t *testing.T) {
	db, ctx := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 3651, "vip", "routing-test")
	createChannelSelectAutoGroupsChannel(t, db, 3652, "default", "routing-test")
	model.InitChannelCache()
	c := ctx()
	selectAndPrepareRoutingTest(t, c)
	p := RoutingPlanFor(c)
	deadline, budget := p.Deadline, p.Budget
	require.NoError(t, db.Model(&model.TokenRouting{}).Where("token_id = ?", 102).Updates(map[string]any{"version": 2, "policy_json": `{"schema_version":1,"mode":"smart","strategy":"custom","models":{"routing-test":{"strategy":"manual","groups":["default","vip"]}}}`}).Error)
	require.ErrorContains(t, BeginRoutingSend(c), "routing_configuration_changed")
	require.Zero(t, p.Sent)
	require.Empty(t, p.Tried)
	retry := &RetryParam{Ctx: c}
	require.True(t, RetryRoutingRebuild(c, retry))
	retry.IncreaseRetry()
	require.Zero(t, retry.GetRetry())
	ch, g := selectAndPrepareRoutingTest(t, c)
	require.Equal(t, 3652, ch.Id)
	require.Equal(t, "default", g)
	require.Equal(t, deadline, p.Deadline)
	require.Equal(t, budget, p.Budget)
	require.NoError(t, BeginRoutingSend(c))
	require.Equal(t, 1, p.Sent)
}

func TestRoutingPlaygroundTemporaryPolicyHasExactSessionBoundary(t *testing.T) {
	db, newContext := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 3701, "vip", "routing-test")
	model.InitChannelCache()
	playground := func() *gin.Context {
		c := newContext()
		c.Set("token_id", 0)
		c.Set("mowan_routing_playground", true)
		c.Request.URL.Path = "/pg/chat/completions"
		return c
	}
	c := playground()
	selectAndPrepareRoutingTest(t, c)
	require.NoError(t, BeginRoutingSend(c))
	for _, kind := range []string{"path", "pat", "token"} {
		denied := playground()
		switch kind {
		case "path":
			denied.Request.URL.Path = "/v1/chat/completions"
		case "pat":
			denied.Set("access_token_ref", "legacy-pat")
		case "token":
			denied.Set("token_id", 102)
		}
		_, _, err := SelectChannelForRequest(denied, "routing-test", &RetryParam{Ctx: denied})
		require.NotNil(t, err, kind)
	}
	fresh := playground()
	selectAndPrepareRoutingTest(t, fresh)
	require.NoError(t, db.Model(&model.User{}).Where("id = ?", 101).Update("status", common.UserStatusDisabled).Error)
	require.Error(t, BeginRoutingSend(fresh))
	require.Zero(t, RoutingPlanFor(fresh).Sent)
}

func TestRoutingPreparedProbeMustStillOwnEpochAtActualSend(t *testing.T) {
	db, ctx := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 3751, "vip", "routing-test")
	model.InitChannelCache()
	c := ctx()
	selectAndPrepareRoutingTest(t, c)
	store := model.RoutingMetricsStore{DB: db}
	k := model.RoutingMetricKey{ClientModel: "routing-test", BusinessGroup: "vip", ProtocolClass: "sync", ProviderKey: "builtin:1:v1", OperationKey: "chat"}
	for _, id := range []string{"a", "b", "c"} {
		_, err := store.ApplyHealthEvent(model.RoutingHealthInput{Key: k, Stage: model.RoutingStageAttempt, EventID: id, Outcome: "failure", Sent: true}, time.Time{})
		require.NoError(t, err)
	}
	claim, won, err := store.ClaimProbeExplicit(k, model.RoutingStageAttempt, "stale-prepared", time.Time{})
	require.NoError(t, err)
	require.True(t, won)
	p := RoutingPlanFor(c)
	p.Probes = []model.RoutingProbeClaim{claim}
	c.Set("mowan_routing_probes_prepared", true)
	_, err = store.ReleaseProbe(claim, time.Time{})
	require.NoError(t, err)
	require.ErrorContains(t, BeginRoutingSend(c), "routing_probe_unavailable")
	require.Zero(t, p.Sent)
	require.Empty(t, p.Tried)
}

func TestRoutingManualSkipsObservedActiveCongestion(t *testing.T) {
	for _, scenario := range []string{"at_peak", "below_peak", "no_sample", "expired_sample", "other_key", "other_stage", "terminal_at_peak", "terminal_no_sample", "active_unavailable"} {
		t.Run(scenario, func(t *testing.T) {
			db, newContext := setupRoutingPlanTest(t)
			createChannelSelectAutoGroupsChannel(t, db, 3981, "vip", "routing-test")
			createChannelSelectAutoGroupsChannel(t, db, 3982, "default", "routing-test")
			model.InitChannelCache()
			c := newContext()
			c.Set("mowan_routing_async", true)
			ch, err := model.GetChannelById(3981, true)
			require.NoError(t, err)
			k, err := RoutingObservationKey(c, "routing-test", "vip", ch, "async")
			require.NoError(t, err)
			store := model.RoutingMetricsStore{DB: db}
			sampleKey := k
			if scenario == "other_key" {
				sampleKey.OperationKey = "other-operation"
			}
			stage := model.RoutingStageAttempt
			if scenario == "other_stage" || scenario == "terminal_at_peak" || scenario == "terminal_no_sample" {
				stage = model.RoutingStageTaskTerminal
			}
			for i := 0; i < 2; i++ {
				require.NoError(t, store.StartLease(model.RoutingMetricLease{RoutingMetricKey: sampleKey, Stage: model.RoutingStageAttempt, ChannelID: 3981, LeaseID: fmt.Sprintf("manual-active-%d", i)}, time.Time{}))
				if stage == model.RoutingStageTaskTerminal && scenario != "other_stage" {
					require.NoError(t, store.SaveTerminalSubmission(k, fmt.Sprintf("manual-terminal-%d", i), 3981, "accepted", "", time.Time{}))
				}
			}
			if scenario != "no_sample" && scenario != "terminal_no_sample" {
				at := time.Time{}
				if scenario == "expired_sample" {
					at = time.Now().Add(-6 * time.Minute)
				}
				_, err := store.ApplyHealthEvent(model.RoutingHealthInput{Key: sampleKey, Stage: stage, EventID: "manual-capacity-success", Outcome: "success", Sent: true, SuccessActive: 2}, at)
				require.NoError(t, err)
			}
			if scenario == "below_peak" {
				require.NoError(t, store.FinishLease("manual-active-0"))
			}
			if scenario == "other_key" {
				// The target has active load but no capacity sample of its own.
				for i := 0; i < 2; i++ {
					require.NoError(t, store.StartLease(model.RoutingMetricLease{RoutingMetricKey: k, Stage: model.RoutingStageAttempt, ChannelID: 3981, LeaseID: fmt.Sprintf("target-active-%d", i)}, time.Time{}))
				}
			}
			if scenario == "active_unavailable" {
				require.NoError(t, db.Migrator().DropTable(&model.RoutingMetricLease{}))
			}
			selected, group, selectErr := SelectChannelForRequest(c, "routing-test", &RetryParam{})
			require.Nil(t, selectErr)
			require.NotNil(t, selected)
			want := "vip"
			if scenario == "at_peak" || scenario == "terminal_at_peak" {
				want = "default"
			}
			require.Equal(t, want, group)
			if scenario == "active_unavailable" {
				require.True(t, c.GetBool("mowan_routing_health_unknown"))
			}
		})
	}
}

func TestBeginRoutingSendAcceptsTrimmedSingleChannelKey(t *testing.T) {
	db, newCtx := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 3991, "vip", "routing-test")
	require.NoError(t, db.Model(&model.Channel{}).Where("id = ?", 3991).Update("key", "sk-single-trimmed\n").Error)
	model.InitChannelCache()

	var ch model.Channel
	require.NoError(t, db.First(&ch, 3991).Error)
	trimmedKey, _, keyErr := ch.GetNextEnabledKey()
	require.Nil(t, keyErr)
	require.Equal(t, "sk-single-trimmed", trimmedKey)

	c := newCtx()
	selected, _, selectErr := SelectChannelForRequest(c, "routing-test", &RetryParam{Ctx: c, ModelName: "routing-test"})
	require.Nil(t, selectErr)
	require.NotNil(t, selected)
	require.Equal(t, 3991, selected.Id)
	c.Set("channel_id", selected.Id)
	common.SetContextKey(c, constant.ContextKeyChannelKey, trimmedKey)

	require.NoError(t, BeginRoutingSend(c))
}

func TestIsAllowedPlaygroundRoutingPath_WorkspaceNativeProtocols(t *testing.T) {
	paths := []string{
		"/v1/messages",
		"/v1/responses",
		"/v1beta/models/gemini-2.5-pro:streamGenerateContent",
		"/v1/chat/completions",
	}
	for _, p := range paths {
		cExternal, _ := gin.CreateTestContext(httptest.NewRecorder())
		cExternal.Request = httptest.NewRequest(http.MethodPost, p, nil)
		assert.False(t, isAllowedPlaygroundRoutingPath(cExternal), "path %s must be blocked without internal workspace flag", p)

		cInternal, _ := gin.CreateTestContext(httptest.NewRecorder())
		cInternal.Request = httptest.NewRequest(http.MethodPost, p, nil)
		cInternal.Set(WorkspaceInternalRelayKey, true)
		assert.True(t, isAllowedPlaygroundRoutingPath(cInternal), "path %s must be allowed with internal workspace flag", p)
	}
}

func TestEffectiveRelayRetryLimit_IsolatesWorkspaceFromExternalAPI(t *testing.T) {
	prev := common.RetryTimes
	t.Cleanup(func() { common.RetryTimes = prev })
	common.RetryTimes = 0

	extCtx, _ := gin.CreateTestContext(httptest.NewRecorder())
	extCtx.Set(WorkspaceRetryLimitCtxKey, 4) // must be ignored without WorkspaceInternalRelayKey
	assert.Equal(t, 0, EffectiveRelayRetryLimit(extCtx))

	wsCtx, _ := gin.CreateTestContext(httptest.NewRecorder())
	wsCtx.Set(WorkspaceInternalRelayKey, true)
	wsCtx.Set(WorkspaceRetryLimitCtxKey, 2)
	assert.Equal(t, 2, EffectiveRelayRetryLimit(wsCtx))

	wsCtx.Set(WorkspaceRetryLimitCtxKey, 99)
	assert.Equal(t, MaxWorkspaceFailoverRetries, EffectiveRelayRetryLimit(wsCtx))

	wsCtx.Set(WorkspaceRetryLimitCtxKey, -3)
	assert.Equal(t, 0, EffectiveRelayRetryLimit(wsCtx))

	// When workspace does not override, falls back to common.RetryTimes
	wsDefaultCtx, _ := gin.CreateTestContext(httptest.NewRecorder())
	wsDefaultCtx.Set(WorkspaceInternalRelayKey, true)
	common.RetryTimes = 3
	assert.Equal(t, 3, EffectiveRelayRetryLimit(wsDefaultCtx))
}

func TestWorkspaceSessionAffinity_UsesPreferModeAndSkipsCLIStrictRules(t *testing.T) {
	db, newCtx := setupRoutingPlanTest(t)
	createChannelSelectAutoGroupsChannel(t, db, 4101, "vip", "claude-sonnet-4-6")
	createChannelSelectAutoGroupsChannel(t, db, 4102, "vip", "claude-sonnet-4-6")
	model.InitChannelCache()

	// Seed a workspace internal /v1/messages request carrying metadata.user_id (which would normally hit
	// the legacy "claude cli trace" strict rule with SkipRetryOnFailure=true!).
	c1 := newCtx()
	c1.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", strings.NewReader(`{"model":"claude-sonnet-4-6","metadata":{"user_id":"mowan_ws_u1_abc"}}`))
	c1.Set(WorkspaceInternalRelayKey, true)
	c1.Set(WorkspaceSessionKeyCtxKey, "conv:ws_conv_1")
	c1.Set(WorkspaceRetryLimitCtxKey, 2)

	_, found := GetPreferredChannelByAffinity(c1, "claude-sonnet-4-6", "smart")
	assert.False(t, found)
	assert.Equal(t, "prefer", RequestPolicy(c1).SessionMode, "workspace session must ALWAYS use prefer mode, never CLI strict")
	assert.False(t, ShouldSkipRetryAfterChannelAffinityFailure(c1), "workspace prefer mode must allow failover retry")
	_, appliedTpl := ApplyChannelAffinityOverrideTemplate(c1, nil)
	assert.False(t, appliedTpl, "workspace session must not apply CLI header passthrough template")

	// Simulate successful completion on channel 4102 -> records smart affinity binding
	common.SetContextKey(c1, constant.ContextKeyUsingGroup, "vip")
	c1.Set("channel_id", 4102)
	RequestPolicy(c1).Successful = true
	RecordChannelAffinity(c1, 4102)

	// Second request in same conversation MUST hit channel 4102 via prefer affinity!
	c2 := newCtx()
	c2.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", strings.NewReader(`{"model":"claude-sonnet-4-6","metadata":{"user_id":"mowan_ws_u1_abc"}}`))
	c2.Set(WorkspaceInternalRelayKey, true)
	c2.Set(WorkspaceSessionKeyCtxKey, "conv:ws_conv_1")
	c2.Set(WorkspaceRetryLimitCtxKey, 2)

	boundID, found2 := GetPreferredChannelByAffinity(c2, "claude-sonnet-4-6", "smart")
	assert.True(t, found2)
	assert.Equal(t, 4102, boundID)
	assert.Equal(t, "prefer", RequestPolicy(c2).SessionMode)
	assert.False(t, ShouldSkipRetryAfterChannelAffinityFailure(c2))
	assert.Equal(t, 3, RoutingPlanFor(c2).Budget, "RoutingPlan Budget must respect workspace retry limit override (1+2)")

	// Different model in same conversation (cross-model transfer) must NOT reuse claude's binding!
	c3 := newCtx()
	c3.Request = httptest.NewRequest(http.MethodPost, "/v1/responses", strings.NewReader(`{"model":"gpt-5.6-sol","prompt_cache_key":"mowan_ws_xyz"}`))
	c3.Set(WorkspaceInternalRelayKey, true)
	c3.Set(WorkspaceSessionKeyCtxKey, "conv:ws_conv_1")
	_, found3 := GetPreferredChannelByAffinity(c3, "gpt-5.6-sol", "smart")
	assert.False(t, found3)
	assert.Equal(t, "prefer", RequestPolicy(c3).SessionMode, "workspace /v1/responses must also avoid codex cli trace strict rule")
}

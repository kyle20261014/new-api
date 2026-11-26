package plugins

import (
	"testing"

	"github.com/QuantumNous/new-api/common"
	"github.com/QuantumNous/new-api/pkg/jsplugin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func TestMowanHailuoMusicPluginContractAndBounds(t *testing.T) {
	generation := jsplugin.DefaultRegistry.Generation()
	require.NotNil(t, generation)

	plugin, found := generation.Get("mowan-hailuo-music")
	require.True(t, found)
	assert.Contains(t, plugin.Meta.Models, "music-2.5")
	assert.Contains(t, plugin.Meta.Models, "music-2.5+")
	assert.True(t, plugin.Meta.SupportsUpstream(jsplugin.UpstreamKindNewAPI))
	assert.Empty(t, plugin.Meta.ChannelTypes)

	// Verify native routes exist both directly and under /{key}
	for _, tc := range []struct {
		method string
		path   string
	}{
		{"POST", "/v1/music_generation"},
		{"POST", "/mowan-hailuo-music/v1/music_generation"},
		{"GET", "/v1/query/music_generation"},
		{"GET", "/mowan-hailuo-music/v1/query/music_generation"},
	} {
		binding, ok := generation.LookupDeclaredRoute(tc.method, tc.path)
		require.True(t, ok, tc.method+" "+tc.path)
		assert.Equal(t, "mowan-hailuo-music", binding.Plugin.Meta.Key)
	}

	// Verify vocal submission, usage extraction, and new_api upstream URL prefixing
	submitVal, err := plugin.Engine.Call(t.Context(), "buildSubmitRequest", map[string]any{
		"baseUrl":       "https://api.minimaxi.com",
		"apiKey":        "sk-test",
		"model":         "music-2.5+",
		"upstreamModel": "music-2.5+",
		"requestBody": map[string]any{
			"model":       "music-2.5+",
			"prompt":      "upbeat synthwave neon night",
			"lyrics":      "[Verse] Running through the midnight rain",
			"mode":        "vocal",
			"sample_rate": 44100,
			"bitrate":     256000,
			"count":       2,
		},
	})
	require.NoError(t, err)
	rawSubmit, err := common.Marshal(submitVal)
	require.NoError(t, err)
	var submitDesc map[string]any
	require.NoError(t, common.Unmarshal(rawSubmit, &submitDesc))
	assert.Equal(t, "https://api.minimaxi.com/v1/music_generation", submitDesc["url"])
	assert.Equal(t, "music_vocal", submitDesc["action"])

	usageVal, err := plugin.Engine.Call(t.Context(), "extractUsage", map[string]any{
		"model":         "music-2.5",
		"upstreamModel": "music-2.5",
		"requestBody": map[string]any{
			"model":  "music-2.5",
			"prompt": "ambient piano",
			"mode":   "instrumental",
			"count":  3,
		},
	})
	require.NoError(t, err)
	rawUsage, err := common.Marshal(usageVal)
	require.NoError(t, err)
	var usageMap map[string]any
	require.NoError(t, common.Unmarshal(rawUsage, &usageMap))
	assert.Equal(t, float64(3), usageMap["songs"])
	assert.Equal(t, "instrumental", usageMap["mode"])

	// Out-of-range count (>10) MUST be rejected before billing!
	_, err = plugin.Engine.Call(t.Context(), "extractUsage", map[string]any{
		"model":         "music-2.5",
		"upstreamModel": "music-2.5",
		"requestBody": map[string]any{
			"model":  "music-2.5",
			"prompt": "pop rock",
			"count":  99,
		},
	})
	require.Error(t, err)
	assert.Contains(t, err.Error(), "between 1 and 10")

	// new_api upstream routes through /mowan-hailuo-music prefix
	gwSubmitVal, err := plugin.Engine.Call(t.Context(), "buildSubmitRequest", map[string]any{
		"baseUrl":       "https://gateway.example",
		"apiKey":        "sk-gw",
		"upstream":      map[string]any{"kind": "new_api"},
		"model":         "music-2.5",
		"upstreamModel": "music-2.5",
		"requestBody": map[string]any{
			"model":  "music-2.5",
			"prompt": "lo-fi beats",
			"mode":   "instrumental",
		},
	})
	require.NoError(t, err)
	rawGw, err := common.Marshal(gwSubmitVal)
	require.NoError(t, err)
	var gwDesc map[string]any
	require.NoError(t, common.Unmarshal(rawGw, &gwDesc))
	assert.Equal(t, "https://gateway.example/mowan-hailuo-music/v1/music_generation", gwDesc["url"])
}

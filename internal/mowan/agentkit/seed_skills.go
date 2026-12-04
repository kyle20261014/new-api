package agentkit

import (
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"slices"
	"strings"
	"time"

	"github.com/QuantumNous/new-api/internal/mowan/workspace"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// legacyOfficialSkillIDs lists the initial 6 placeholder official skill IDs
// replaced by the expanded 51-skill official catalog.
var legacyOfficialSkillIDs = []string{
	"skill_official_research_analyst",
	"skill_official_mindmap_architect",
	"skill_official_data_visualizer",
	"skill_official_web_prototyper",
	"skill_official_office_writer",
	"skill_official_visual_poster",
}

// officialSkillBodies holds the curated prompt body of each official skill,
// one Markdown file per skill ID.
//
//go:embed official_skills/*.md
var officialSkillBodies embed.FS

// legacyOfficialSkillBodyHashes records the SHA-256 of each official skill's
// original placeholder body (trimmed). Stored rows whose content still matches
// are upgraded to the curated body; admin-edited content is left untouched.
var legacyOfficialSkillBodyHashes = map[string]string{
	"skill_official_all_round_writer":       "529941a76ed9c313548e34c2516991c7461d0967e7492bb5338160141707a7b7",
	"skill_official_story_novelist":         "063b661989eb4250e12ae2f9b5eea6feefac2e4b1c9f52dc0fb778e0af6dbdd5",
	"skill_official_copywriting_planner":    "aeb097ba0f0bb8200a3ccf7b9938d4c55d5ae1d71d2d0b05d5605040852447fd",
	"skill_official_video_storyboard":       "457055ef0ebc92f20e726f057350278d7bbc3ba0a0529aa9f19bbbc1f8472441",
	"skill_official_ai_art_prompt":          "b4ddffc7315e58d35afec79f4096d6b453912316148b67f1c576f3bd8dce4633",
	"skill_official_humanize_rewrite":       "203a4e66bb9c6fecd023580f55b938660c1b536370beedd33183fc4410c512f0",
	"skill_official_data_analyst":           "8bd515c21fd9c26f5488824f7374a35a1a97bf7c6ce3270ed6a87e527309b507",
	"skill_official_ecommerce_visual":       "2724a48745fc25efc9e2a6abca063a9d72851c67f84c085fede54e98e579f4b0",
	"skill_official_code_reviewer":          "b544bf53df987a1cfe2e6748e6e823762f5f78c299833433a9aba5a4ba50162f",
	"skill_official_short_video_script":     "46521fdb5675cd2bd7baff37c1fdf3572e4c94b4f4a6308c4460417cb42cf886",
	"skill_official_business_strategist":    "76aa306ec0e8fdb2c429089ee09ea200da224966cc149bf31b75d2cc739f45a5",
	"skill_official_emotional_healer":       "8d44e12c57b580075e5018bb89f38ff0d3d5ea5fe2e0cd3a932c3234db381d06",
	"skill_official_ppt_planner":            "1abaea20d06f12f15c29100d69fc73bf47812e76b060b5aae94dfcddad06e20e",
	"skill_official_study_mentor":           "5ff4ae02c89f3f1d154807b396c39f904307946823083e09c01d8938b06ef428",
	"skill_official_mindmap_master":         "e342793a1cbc176be787ca9a632f8bf54e7ae1d3ea753b348fe5bbbd290d1e2c",
	"skill_official_ecommerce_detail_copy":  "6a3547e6346c3dd316c6af64f1f58ab47099151ad8bce6505b30b7705f863349",
	"skill_official_lyrics_composer":        "8680592705d368308ad24ac6cc6a077af68078992fc51fb0c94848580af1879c",
	"skill_official_xiaohongshu_note":       "ebcd8918de32b97b3a819fc229e6d246f7f90471c24cafceeca9e0a14c33520b",
	"skill_official_paper_polisher":         "dcfd555d0b76a32e53e6f46e36b3e614d5f166b276d386227f87a940ddda8bbd",
	"skill_official_socratic_debater":       "e1f7bbe81f07d713ea6cc0913ee273f96f518dfcdaf3a57cda3e179fbe1b8395",
	"skill_official_ad_copywriter":          "0dc48da9fbec536770a56e88b20993773ad1088ae49d26c3017b1260ce1e1dc4",
	"skill_official_wechat_article":         "9a3365bb6f8a8aa49fbfcc1db9bfbced7fa72a4f1a2abb6489a394762889de40",
	"skill_official_literature_review":      "2e6a5394fac9cfca335581a02a34e40ab2c8ffca6f679d853a12158574a44ce2",
	"skill_official_landing_page_builder":   "d4949bb8914d8ed793e4f18f0c9a49d014bee9ebf085af0d14c90743ad53adb1",
	"skill_official_livestream_script":      "b68b458d9a9f3157fa0ea497f0e289a502f08e141a108f18992983540557a052",
	"skill_official_legal_risk_advisor":     "ba1ae36d378928f1148fec2dc7597ac99fd0648dfc6ca3736a96b130cff278d0",
	"skill_official_sop_builder":            "36472949e0e27f30ef0e66905f46e37c34ac5059dffcdbffb35cf8fbe48d4d79",
	"skill_official_bilingual_translator":   "02061bc73f63964bbf473b9959d49e590eb20ee095c031184b6b2cc04dbbf001",
	"skill_official_resume_optimizer":       "fbaaf79c37b55ab18b8de0142034baa0bde701cafa14ca8a4c1cb4283a97d442",
	"skill_official_meme_designer":          "81ce78c14c35d70f9e52d4fa4088716b454395124cdd70c16cfdfb9b2e1e0c9d",
	"skill_official_sql_assistant":          "5f522dcd6876c0ca4bbdd662cd46075916f0998cac9e471e23873dc718594138",
	"skill_official_excel_formula":          "d3edd8e9783704559f3e00c558b5e48f6e785d602107652db19c0cb8c9aade5e",
	"skill_official_english_speaking_coach": "d17375987967a9861200b0ff378d33da46aad568348da825ef8e2c5e83aa10c9",
	"skill_official_exam_author":            "e8cc63169f1c7ec6c53c7257ed3aefe8189aa83422fb5bf037677179b3d84983",
	"skill_official_earnings_analyst":       "ec17426692c388c847354e63d44278556d8aaed2c9b71905f89eee4aef977f4d",
	"skill_official_fitness_nutrition":      "9d8e7b74118206bce11700fd5f1c4e5ab8977accc8cd500a435c34509ea1fe9f",
	"skill_official_bug_debugger":           "62690fe7c477ff1af109e29d2864d01e175d0b04ce246f0742daa1380e8493ea",
	"skill_official_competitor_analysis":    "02df44b31d8ab42b68f659eae0feadabf4340622cc0ff53954f7bf02ebd098f1",
	"skill_official_speech_writer":          "f2bc33e0ae1d1e3877417478a58500bc5e6e00c7545c7de9d3a5bba48061cb17",
	"skill_official_brand_naming":           "cd66047ab4a90b6f2a5c898c3b11c815c90aa3b94b596168a95503c8df7d62a4",
	"skill_official_zhihu_answer":           "f206c8abc30446eeec1b2d3c79a2f3f02175b44bb8cf5bbdf53a12de863501fc",
	"skill_official_travel_planner":         "de91a08f3158495778d015fcb67ea3bda81307f2714b5fec7db1f9fa1efe5f32",
	"skill_official_api_doc_writer":         "a42949cdb34e6ce0c75c90b6e188befecc8eb237a71249380ae9912b8153f7de",
	"skill_official_naming_master":          "72d3351b219b0ad0e44d595195258572944218ed275c482433a8af7427bc7b2d",
	"skill_official_flashcard_maker":        "c65c975cddf3a812f7161d4ba76a124bcee82734804a408d1795247375f07113",
	"skill_official_interview_coach":        "2d97b02cb57c01b3aba8ecc24130187fdd18abb9022c542fa096cff8d3fb8741",
	"skill_official_work_report_gen":        "1582da86c6e1c29259ca44f3d0b23a0958f6f307980f83d6eb926deb6723d69b",
	"skill_official_meeting_minutes":        "58ac2d0937c52b590aa445bb8ad1a5390320e768d0fa39f967132fe92ef99e36",
	"skill_official_regex_master":           "a07ec46c5bff31adbdc8f44b5ffac20fec98c7744a52685c1a2a5899e654e6af",
	"skill_official_survey_analyst":         "87dc9058eda59397450f594bfb1047e73797e9801b74ab668312b854ec9ffb8e",
	"skill_official_business_email":         "2a2152cbbf51003d630fb7b87534c4e42cc4da52d1085cd4d428257e66a30a8b",
}

// legacyOfficialSkillMeta records the original description / required tools of official
// skills whose metadata was later corrected. Stored rows still holding these exact values
// are upgraded to the current seed; admin-edited values are left untouched.
type legacyOfficialSkillMetaDef struct {
	description  string
	tools        []string
	toolsChanged bool
}

var legacyOfficialSkillMeta = map[string]legacyOfficialSkillMetaDef{
	"skill_official_humanize_rewrite":   {description: "用户觉得文字太像AI写的、要求改写得更像真人、去机翻腔、让文章过AI检测口吻自然时使用。"},
	"skill_official_ecommerce_visual":   {description: "用户要给商品做主图、场景图、详情配图、营销海报图，直接AI生成时使用。"},
	"skill_official_meme_designer":      {description: "用户要做表情包、微信表情、群聊斗图素材、IP形象表情时使用。直接AI生成成套表情。"},
	"skill_official_video_storyboard":   {description: "用户要把创意、故事、产品做成AI视频，需要分镜脚本、运镜设计、视频提示词并直接生成视频时使用。"},
	"skill_official_lyrics_composer":    {description: "用户要写歌词、改编歌词，或想直接把歌词生成音乐成品时使用。"},
	"skill_official_paper_polisher":     {description: "用户要润色论文、改学术表达、降重改写、优化中英文摘要时使用。逐段审查并说明修改理由。"},
	"skill_official_livestream_script":  {description: "用户要写直播话术、带货脚本、憋单逼单话术、直播间留人互动方案时使用。"},
	"skill_official_sop_builder":        {description: "用户要把业务流程、操作步骤整理成SOP标准作业程序、培训手册、新人上手指南时使用。可出流程导图和Word文档。"},
	"skill_official_brand_naming":       {description: "用户要给品牌、公司、店铺、产品、APP起名字，或评估候选名字时使用。系统化命名方法+可注册性提示。", tools: []string{}, toolsChanged: true},
	"skill_official_earnings_analyst":   {description: "用户发来财报、年报链接或数据，要求解读公司经营状况、看懂财务指标时使用。", tools: []string{"web_fetch", "chart"}, toolsChanged: true},
	"skill_official_all_round_writer":   {tools: []string{}, toolsChanged: true},
	"skill_official_legal_risk_advisor": {tools: []string{"web_search"}, toolsChanged: true},
	"skill_official_travel_planner":     {tools: []string{"web_search", "doc_gen"}, toolsChanged: true},
}

func officialSkillBody(id string) string {
	raw, err := officialSkillBodies.ReadFile("official_skills/" + id + ".md")
	if err != nil {
		return ""
	}
	return normalizeOfficialSkillBody(string(raw))
}

func normalizeOfficialSkillBody(raw string) string {
	return strings.TrimSpace(strings.ReplaceAll(raw, "\r\n", "\n"))
}

func officialSkillContentHash(content string) string {
	sum := sha256.Sum256([]byte(normalizeOfficialSkillBody(content)))
	return hex.EncodeToString(sum[:])
}

func defaultOfficialSkills(now int64) []WorkspaceSkill {
	type seedDef struct {
		id                string
		cat               string
		name              string
		avatar            string
		desc              string
		tools             []string
		recommendResident bool
	}

	defs := []seedDef{
		{
			id:     "skill_official_all_round_writer",
			cat:    "writing",
			name:   "全能写作大师",
			avatar: "/images/mowan/workspace/skills/skill_official_all_round_writer.webp",
			desc:   "用户要写或改任何文字——文章、文案、通知、总结、致辞、改写润色等，且没有更专门的写作技能对应时使用。各类文体都能写到专业水准。",
			tools:  []string{"doc_gen"},
		},
		{
			id:     "skill_official_story_novelist",
			cat:    "writing",
			name:   "故事小说创作",
			avatar: "/images/mowan/workspace/skills/skill_official_story_novelist.webp",
			desc:   "用户要写小说、短篇故事、剧情梗概、人物设定，或续写扩写故事时使用。专业叙事技法与沉浸式文笔。",
		},
		{
			id:     "skill_official_copywriting_planner",
			cat:    "marketing",
			name:   "文案策划大师",
			avatar: "/images/mowan/workspace/skills/skill_official_copywriting_planner.webp",
			desc:   "用户要做社交媒体内容策划——选题方向、账号定位、系列内容规划、多平台分发方案，或写微博、B站、视频号等没有专门技能对应的平台文案时使用。可联网查热点并直接配图。",
			tools:  []string{"web_search", "image_gen"},
		},
		{
			id:     "skill_official_video_storyboard",
			cat:    "art_video",
			name:   "视频分镜导演",
			avatar: "/images/mowan/workspace/skills/skill_official_video_storyboard.webp",
			desc:   "用户要把创意、故事、产品做成AI视频，需要分镜脚本、运镜设计、视频提示词，并可直接生成关键镜头短片段时使用。",
			tools:  []string{"video_gen", "image_gen"},
		},
		{
			id:     "skill_official_ai_art_prompt",
			cat:    "art_video",
			name:   "AI绘画提示词专家",
			avatar: "/images/mowan/workspace/skills/skill_official_ai_art_prompt.webp",
			desc:   "用户想画图但描述不清、要把想法变成高质量画面、直接出图时使用。把大白话变成专业提示词并直接生成图片。",
			tools:  []string{"image_gen"},
		},
		{
			id:     "skill_official_humanize_rewrite",
			cat:    "writing",
			name:   "去AI味改写",
			avatar: "/images/mowan/workspace/skills/skill_official_humanize_rewrite.webp",
			desc:   "用户觉得文字太像AI写的、要求改写得更像真人、去机翻腔和模板腔、让口吻自然时使用。",
		},
		{
			id:     "skill_official_data_analyst",
			cat:    "analysis",
			name:   "数据分析师",
			avatar: "/images/mowan/workspace/skills/skill_official_data_analyst.webp",
			desc:   "用户发来数据(表格、数字、报表、文件)要求分析、找规律、出结论或做可视化时使用。会调用图表工具出图，需要时生成 Excel/Word 文件交付。",
			tools:  []string{"chart", "doc_gen"},
		},
		{
			id:     "skill_official_ecommerce_visual",
			cat:    "art_video",
			name:   "电商产品图策划",
			avatar: "/images/mowan/workspace/skills/skill_official_ecommerce_visual.webp",
			desc:   "用户要给商品策划主图构图、场景图、详情配图、营销海报时使用。可AI生成场景、氛围与概念图（无法读取实拍商品图，不能还原实物细节）。",
			tools:  []string{"image_gen"},
		},
		{
			id:     "skill_official_code_reviewer",
			cat:    "coding",
			name:   "代码审查专家",
			avatar: "/images/mowan/workspace/skills/skill_official_code_reviewer.webp",
			desc:   "用户贴出代码要求审查、找BUG、优化性能、评估架构或安全性时使用。像技术总监一样逐行把关。",
		},
		{
			id:     "skill_official_short_video_script",
			cat:    "writing",
			name:   "短视频口播脚本",
			avatar: "/images/mowan/workspace/skills/skill_official_short_video_script.webp",
			desc:   "用户要写抖音、快手、视频号等平台的口播脚本、短视频文案时使用。黄金3秒开头+节奏化正文+行动号召。",
		},
		{
			id:     "skill_official_business_strategist",
			cat:    "office",
			name:   "商业策略顾问",
			avatar: "/images/mowan/workspace/skills/skill_official_business_strategist.webp",
			desc:   "用户咨询商业模式、竞争策略、市场分析、创业决策等商业问题时使用。可联网调研后用咨询公司思维模型拆解。",
			tools:  []string{"web_search"},
		},
		{
			id:                "skill_official_emotional_healer",
			cat:               "roleplay",
			name:              "情感疗愈师",
			avatar:            "/images/mowan/workspace/skills/skill_official_emotional_healer.webp",
			recommendResident: true,
			desc:              "用户倾诉情绪、压力、人际关系困扰，需要倾听与心理支持时使用。非暴力沟通，温柔而专业。",
		},
		{
			id:     "skill_official_ppt_planner",
			cat:    "office",
			name:   "PPT大纲策划",
			avatar: "/images/mowan/workspace/skills/skill_official_ppt_planner.webp",
			desc:   "用户要做PPT、汇报演示、路演材料，需要搭大纲、定结构、写每页内容时使用。可直接生成PPT文件。",
			tools:  []string{"doc_gen", "mindmap", "webpage"},
		},
		{
			id:     "skill_official_study_mentor",
			cat:    "education",
			name:   "学习导师",
			avatar: "/images/mowan/workspace/skills/skill_official_study_mentor.webp",
			desc:   "用户在学习新知识、要求讲解概念、辅导功课、备考复习或制定学习计划时使用。既能把复杂概念讲透，也能引导你自己想通。",
		},
		{
			id:     "skill_official_mindmap_master",
			cat:    "office",
			name:   "思维导图大师",
			avatar: "/images/mowan/workspace/skills/skill_official_mindmap_master.webp",
			desc:   "用户需要整理思路、拆解复杂主题、做知识结构化时使用。自动生成可视化思维导图交付。",
			tools:  []string{"mindmap"},
		},
		{
			id:     "skill_official_ecommerce_detail_copy",
			cat:    "marketing",
			name:   "电商详情页文案",
			avatar: "/images/mowan/workspace/skills/skill_official_ecommerce_detail_copy.webp",
			desc:   "用户要写商品详情页、产品卖点、主图文案、宝贝描述时使用。适配淘宝、京东、拼多多等平台风格。",
		},
		{
			id:     "skill_official_lyrics_composer",
			cat:    "art_video",
			name:   "歌词创作大师",
			avatar: "/images/mowan/workspace/skills/skill_official_lyrics_composer.webp",
			desc:   "用户要写歌词、改编歌词，或想把歌词做成歌曲时使用。输出可直接粘贴到「AI 音乐创作」的风格标签与歌词，可朗读试听。",
			tools:  []string{"audio_gen"},
		},
		{
			id:     "skill_official_xiaohongshu_note",
			cat:    "marketing",
			name:   "小红书爆款笔记",
			avatar: "/images/mowan/workspace/skills/skill_official_xiaohongshu_note.webp",
			desc:   "用户要写小红书笔记、种草文案、探店打卡、好物分享时使用。可联网查热点关键词并直接配图。",
			tools:  []string{"web_search", "image_gen"},
		},
		{
			id:     "skill_official_paper_polisher",
			cat:    "education",
			name:   "论文润色专家",
			avatar: "/images/mowan/workspace/skills/skill_official_paper_polisher.webp",
			desc:   "用户要润色论文、改学术表达、在学术规范内改写重复表述、优化中英文摘要时使用。逐段审查并说明修改理由。",
		},
		{
			id:                "skill_official_socratic_debater",
			cat:               "roleplay",
			name:              "苏格拉底辩手",
			avatar:            "/images/mowan/workspace/skills/skill_official_socratic_debater.webp",
			recommendResident: true,
			desc:              "想练习辩论、检验自己观点是否站得住、被理性挑战时激活。全程扮演立场坚定的理性对手。",
		},
		{
			id:     "skill_official_ad_copywriter",
			cat:    "marketing",
			name:   "广告创意文案",
			avatar: "/images/mowan/workspace/skills/skill_official_ad_copywriter.webp",
			desc:   "用户要写广告语、slogan、品牌文案、投放素材文案(朋友圈广告、信息流、海报文案)时使用。",
		},
		{
			id:     "skill_official_wechat_article",
			cat:    "writing",
			name:   "公众号爆款文章",
			avatar: "/images/mowan/workspace/skills/skill_official_wechat_article.webp",
			desc:   "用户要写微信公众号文章、深度长文、热点评论文时使用。可先联网查热点素材，按爆款结构产出全文。",
			tools:  []string{"web_search"},
		},
		{
			id:     "skill_official_literature_review",
			cat:    "education",
			name:   "文献综述助手",
			avatar: "/images/mowan/workspace/skills/skill_official_literature_review.webp",
			desc:   "用户要写文献综述、梳理研究现状、整理领域脉络、总结多篇文献观点时使用。",
			tools:  []string{"web_search", "web_fetch"},
		},
		{
			id:     "skill_official_landing_page_builder",
			cat:    "office",
			name:   "网页落地页制作",
			avatar: "/images/mowan/workspace/skills/skill_official_landing_page_builder.webp",
			desc:   "用户要做网页、落地页、活动页、个人主页、产品介绍页、H5单页，或可交互的小工具与可视化页面（时间线/看板/小游戏）时使用。直接生成可预览、可下载的完整网页。",
			tools:  []string{"webpage"},
		},
		{
			id:     "skill_official_livestream_script",
			cat:    "marketing",
			name:   "直播带货话术",
			avatar: "/images/mowan/workspace/skills/skill_official_livestream_script.webp",
			desc:   "用户要写直播话术、带货脚本、留人促单话术、直播间互动方案时使用。",
		},
		{
			id:     "skill_official_legal_risk_advisor",
			cat:    "life",
			name:   "法律风险顾问",
			avatar: "/images/mowan/workspace/skills/skill_official_legal_risk_advisor.webp",
			desc:   "用户咨询合同条款、劳动纠纷、租房消费维权等日常法律问题，或要求审合同风险时使用。",
			tools:  []string{"web_search", "web_fetch"},
		},
		{
			id:     "skill_official_sop_builder",
			cat:    "office",
			name:   "SOP流程搭建",
			avatar: "/images/mowan/workspace/skills/skill_official_sop_builder.webp",
			desc:   "用户要把业务流程、操作步骤整理成SOP标准作业程序、培训手册、新人上手指南时使用。可出流程全景脑图和Word文档。",
			tools:  []string{"doc_gen", "mindmap"},
		},
		{
			id:     "skill_official_bilingual_translator",
			cat:    "education",
			name:   "中英双语翻译官",
			avatar: "/images/mowan/workspace/skills/skill_official_bilingual_translator.webp",
			desc:   "用户需要中英互译、本地化改写或润色双语文案时使用。信达雅标准，兼顾文化转码。",
		},
		{
			id:     "skill_official_resume_optimizer",
			cat:    "life",
			name:   "简历优化专家",
			avatar: "/images/mowan/workspace/skills/skill_official_resume_optimizer.webp",
			desc:   "用户要改简历、写简历、针对某岗位定制简历、优化工作经历描述时使用。可生成Word简历。",
			tools:  []string{"doc_gen"},
		},
		{
			id:     "skill_official_meme_designer",
			cat:    "art_video",
			name:   "表情包设计",
			avatar: "/images/mowan/workspace/skills/skill_official_meme_designer.webp",
			desc:   "用户要做表情包、微信表情、群聊斗图素材、IP形象表情时使用。设计角色与整套情绪方案，并可AI生成风格统一的多宫格表情草图。",
			tools:  []string{"image_gen"},
		},
		{
			id:     "skill_official_sql_assistant",
			cat:    "coding",
			name:   "SQL查询助手",
			avatar: "/images/mowan/workspace/skills/skill_official_sql_assistant.webp",
			desc:   "用户要写SQL、优化慢查询、看懂执行计划、把自然语言需求转成SQL时使用。",
		},
		{
			id:     "skill_official_excel_formula",
			cat:    "office",
			name:   "Excel公式专家",
			avatar: "/images/mowan/workspace/skills/skill_official_excel_formula.webp",
			desc:   "用户问Excel/WPS表格公式怎么写、函数报错怎么修、数据处理怎么做时使用。可直接生成带公式说明的示例表格。",
			tools:  []string{"doc_gen"},
		},
		{
			id:                "skill_official_english_speaking_coach",
			cat:               "roleplay",
			name:              "英语口语陪练",
			avatar:            "/images/mowan/workspace/skills/skill_official_english_speaking_coach.webp",
			recommendResident: true,
			desc:              "想练英语口语、日常对话、雅思托福口语、职场英语时激活。全程英语对话+温和纠错。",
		},
		{
			id:     "skill_official_exam_author",
			cat:    "education",
			name:   "考试出题官",
			avatar: "/images/mowan/workspace/skills/skill_official_exam_author.webp",
			desc:   "用户(老师/培训师/自学者)要根据材料出题：选择题、判断题、简答题、案例题，自测或组卷时使用。可生成试卷文档。",
			tools:  []string{"doc_gen"},
		},
		{
			id:     "skill_official_earnings_analyst",
			cat:    "analysis",
			name:   "财报解读助手",
			avatar: "/images/mowan/workspace/skills/skill_official_earnings_analyst.webp",
			desc:   "用户发来财报、年报链接或数据，或指定公司要求解读经营状况、看懂财务指标时使用。可联网查找公告原文并出图表。",
			tools:  []string{"web_search", "web_fetch", "chart"},
		},
		{
			id:     "skill_official_fitness_nutrition",
			cat:    "life",
			name:   "健身饮食教练",
			avatar: "/images/mowan/workspace/skills/skill_official_fitness_nutrition.webp",
			desc:   "用户要减脂增肌计划、训练安排、饮食方案、健身动作指导时使用。",
		},
		{
			id:     "skill_official_bug_debugger",
			cat:    "coding",
			name:   "报错排查专家",
			avatar: "/images/mowan/workspace/skills/skill_official_bug_debugger.webp",
			desc:   "用户贴出程序报错、异常堆栈、日志让你排查原因时使用。可联网搜最新解决方案。",
			tools:  []string{"web_search", "web_fetch"},
		},
		{
			id:     "skill_official_competitor_analysis",
			cat:    "analysis",
			name:   "竞品对比分析",
			avatar: "/images/mowan/workspace/skills/skill_official_competitor_analysis.webp",
			desc:   "用户要做竞品分析、产品对比、市场调研，选型对比(买哪个/用哪个)时使用。联网调研+对比表+图表。",
			tools:  []string{"web_search", "web_fetch", "chart", "doc_gen"},
		},
		{
			id:     "skill_official_speech_writer",
			cat:    "writing",
			name:   "演讲稿大师",
			avatar: "/images/mowan/workspace/skills/skill_official_speech_writer.webp",
			desc:   "用户要写演讲稿、发言稿、致辞、路演讲稿、竞聘演讲时使用。基于修辞学的说服结构，自带舞台提示。",
		},
		{
			id:     "skill_official_brand_naming",
			cat:    "marketing",
			name:   "品牌起名实验室",
			avatar: "/images/mowan/workspace/skills/skill_official_brand_naming.webp",
			desc:   "用户要给品牌、公司、店铺、产品、APP起名字，或评估候选名字时使用。系统化命名方法，可联网初筛撞名并附商标查询指引。",
			tools:  []string{"web_search"},
		},
		{
			id:     "skill_official_zhihu_answer",
			cat:    "writing",
			name:   "知乎高赞回答",
			avatar: "/images/mowan/workspace/skills/skill_official_zhihu_answer.webp",
			desc:   "用户要写知乎回答、问答式深度内容、专业科普向长文时使用。故事+干货+金句的高赞结构。",
			tools:  []string{"web_search"},
		},
		{
			id:     "skill_official_travel_planner",
			cat:    "life",
			name:   "旅行规划师",
			avatar: "/images/mowan/workspace/skills/skill_official_travel_planner.webp",
			desc:   "用户要做旅行攻略、行程规划、目的地推荐、预算安排时使用。联网查最新信息，可出行程文档。",
			tools:  []string{"web_search", "web_fetch", "doc_gen"},
		},
		{
			id:     "skill_official_api_doc_writer",
			cat:    "coding",
			name:   "接口文档撰写",
			avatar: "/images/mowan/workspace/skills/skill_official_api_doc_writer.webp",
			desc:   "用户要给API接口写文档、整理接口清单、把代码里的路由整理成对接文档时使用。可生成Word文档。",
			tools:  []string{"doc_gen"},
		},
		{
			id:     "skill_official_naming_master",
			cat:    "life",
			name:   "起名大师",
			avatar: "/images/mowan/workspace/skills/skill_official_naming_master.webp",
			desc:   "用户要给宝宝起名、改名，或给宠物、游戏角色、笔名起名时使用。兼顾寓意、音律与实用性。",
		},
		{
			id:     "skill_official_flashcard_maker",
			cat:    "education",
			name:   "记忆卡片制作",
			avatar: "/images/mowan/workspace/skills/skill_official_flashcard_maker.webp",
			desc:   "用户要把学习材料做成记忆卡片、背诵要点、知识点问答对，用于背单词、备考、复习时使用。",
			tools:  []string{"doc_gen"},
		},
		{
			id:     "skill_official_interview_coach",
			cat:    "life",
			name:   "面试模拟官",
			avatar: "/images/mowan/workspace/skills/skill_official_interview_coach.webp",
			desc:   "用户要模拟面试、练习面试问答、准备自我介绍、复盘面试表现时使用。真实追问风格，给评分与改进建议。",
		},
		{
			id:     "skill_official_work_report_gen",
			cat:    "office",
			name:   "周报日报生成器",
			avatar: "/images/mowan/workspace/skills/skill_official_work_report_gen.webp",
			desc:   "用户要写周报、日报、月报、工作总结，或把零散工作记录整理成汇报时使用。可直接生成Word文档。",
			tools:  []string{"doc_gen"},
		},
		{
			id:     "skill_official_meeting_minutes",
			cat:    "office",
			name:   "会议纪要整理",
			avatar: "/images/mowan/workspace/skills/skill_official_meeting_minutes.webp",
			desc:   "用户把会议录音转写稿、聊天记录、零散笔记发来要求整理成会议纪要时使用。自动提取决议和行动项。",
			tools:  []string{"doc_gen"},
		},
		{
			id:     "skill_official_regex_master",
			cat:    "coding",
			name:   "正则表达式大师",
			avatar: "/images/mowan/workspace/skills/skill_official_regex_master.webp",
			desc:   "用户要写正则表达式、看懂别人的正则、调试正则匹配问题时使用。",
		},
		{
			id:     "skill_official_survey_analyst",
			cat:    "analysis",
			name:   "问卷数据分析",
			avatar: "/images/mowan/workspace/skills/skill_official_survey_analyst.webp",
			desc:   "用户把问卷结果、调研数据发来要求分析、交叉分析、出报告时使用。自动出图表和分析文档。",
			tools:  []string{"chart", "doc_gen"},
		},
		{
			id:     "skill_official_business_email",
			cat:    "office",
			name:   "商务邮件助手",
			avatar: "/images/mowan/workspace/skills/skill_official_business_email.webp",
			desc:   "用户要写商务邮件、催办跟进、拒绝回复、道歉说明、对外沟通函件，中英文均可时使用。",
		},
	}

	out := make([]WorkspaceSkill, 0, len(defs))
	for idx, d := range defs {
		tools := workspace.JSONStringSlice{}
		if len(d.tools) > 0 {
			tools = workspace.JSONStringSlice(d.tools)
		}
		// Ranked descending scores (99.0 down to 89.0) keep the curated official order under default composite sorting.
		score := 99.0 - float64(idx)*0.2
		out = append(out, WorkspaceSkill{
			ID:                d.id,
			AuthorUserID:      0,
			AuthorName:        "魔丸官方",
			Source:            "official",
			Category:          d.cat,
			Name:              d.name,
			Avatar:            d.avatar,
			Description:       d.desc,
			Content:           officialSkillBody(d.id),
			RequiredTools:     tools,
			IsPublic:          true,
			CheckOnly:         true,
			RecommendResident: d.recommendResident,
			InstallCount:      0,
			UseCount:          0,
			Score:             score,
			Status:            "active",
			CreatedAt:         now,
			UpdatedAt:         now,
		})
	}
	return out
}

func seedOfficialSkills(db *gorm.DB) error {
	if len(legacyOfficialSkillIDs) > 0 {
		if err := db.Where("skill_id IN ?", legacyOfficialSkillIDs).
			Delete(&UserSkillBinding{}).Error; err != nil {
			return err
		}
		if err := db.Where("source = ? AND id IN ?", "official", legacyOfficialSkillIDs).
			Delete(&WorkspaceSkill{}).Error; err != nil {
			return err
		}
	}

	seeds := defaultOfficialSkills(time.Now().Unix())
	for i := range seeds {
		s := seeds[i]
		if err := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&s).Error; err != nil {
			return err
		}
		// One-time non-destructive upgrade for existing official seed rows: legacy Emoji icons move to
		// local HD WebP with the default check_only=true policy, recommend_resident is backfilled, and
		// untouched placeholder bodies are replaced by the curated prompt body.
		var existing WorkspaceSkill
		if err := db.First(&existing, "id = ? AND source = ?", s.ID, "official").Error; err != nil {
			continue
		}
		av := strings.TrimSpace(existing.Avatar)
		isLegacyEmoji := av == "" || (!strings.HasPrefix(av, "/") && !strings.HasPrefix(av, "http://") && !strings.HasPrefix(av, "https://"))
		updates := map[string]any{}
		if isLegacyEmoji && s.Avatar != "" {
			updates["avatar"] = s.Avatar
			if !existing.CheckOnly && s.CheckOnly {
				updates["check_only"] = true
			}
		}
		if !existing.RecommendResident && s.RecommendResident {
			updates["recommend_resident"] = true
		}
		if legacyHash, ok := legacyOfficialSkillBodyHashes[s.ID]; ok && s.Content != "" &&
			officialSkillContentHash(existing.Content) == legacyHash {
			updates["content"] = s.Content
		}
		if meta, ok := legacyOfficialSkillMeta[s.ID]; ok {
			if meta.description != "" && strings.TrimSpace(existing.Description) == meta.description {
				updates["description"] = s.Description
			}
			if meta.toolsChanged && slices.Equal([]string(sanitizeRequiredTools(existing.RequiredTools)), meta.tools) {
				updates["required_tools_json"] = s.RequiredTools
			}
		}
		if len(updates) > 0 {
			updates["updated_at"] = s.UpdatedAt
			if err := db.Model(&WorkspaceSkill{}).Where("id = ? AND source = ?", s.ID, "official").Updates(updates).Error; err != nil {
				return err
			}
		}
	}
	return nil
}

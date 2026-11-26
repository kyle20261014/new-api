"""Generate typed demo data from the read-only llm-platform-replica research.

Inputs are the research artefacts copied/available in the original checkout.
Outputs are TypeScript modules under src/features/mowan/llm-demo/data.
Run from web/:  python scripts/llm-demo/generate-data.py
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[2]
SRC = Path(
    r"D:\Caiqy\Projects\mowan-ai\mowan-ai-gateway\planning\llm-platform-replica\detail"
)
OUT = ROOT / "src" / "features" / "mowan" / "llm-demo" / "data"
OUT.mkdir(parents=True, exist_ok=True)


def read_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"))


def slug(text: str) -> str:
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", "-", text)
    return text.strip("-")


def ts(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


VENDOR_RULES = [
    ("豆包", "字节跳动"),
    ("Kimi", "月之暗面"),
    ("mimo", "小米"),
    ("混元", "腾讯"),
    ("千问", "阿里巴巴"),
    ("DS-", "DeepSeek"),
    ("MiniMax", "MiniMax"),
    ("GLM", "智谱AI"),
    ("Step", "阶跃星辰"),
    ("TT Image", "大厂直供"),
    ("纳米香蕉", "大厂直供"),
    ("Midjourney", "MidJourney"),
    ("VIDU", "vidu"),
    ("Vidu", "vidu"),
    ("即梦", "字节跳动"),
    ("万相", "阿里巴巴"),
    ("可灵", "快手"),
    ("SD ", "字节跳动"),
    ("海螺", "MiniMax"),
    ("Suno", "Suno"),
    ("快乐马", "阿里巴巴"),
    ("Pix", "PixVerse"),
    ("Vega", "腾讯"),
    ("视频超分", "大厂直供"),
]


def vendor_of(name: str, description: str) -> str:
    for prefix, vendor in VENDOR_RULES:
        if name.startswith(prefix):
            return vendor
    for marker, vendor in [
        ("字节跳动", "字节跳动"),
        ("月之暗面", "月之暗面"),
        ("腾讯", "腾讯"),
        ("阿里", "阿里巴巴"),
        ("DeepSeek", "DeepSeek"),
        ("深度求索", "DeepSeek"),
        ("智谱", "智谱AI"),
        ("MiniMax", "MiniMax"),
        ("小米", "小米"),
        ("阶跃", "阶跃星辰"),
        ("快手", "快手"),
        ("Suno", "Suno"),
        ("生数", "vidu"),
        ("PixVerse", "PixVerse"),
    ]:
        if marker in description:
            return vendor
    return "大厂直供"


def parse_rating(text: str, default: int = 100) -> tuple[int, str]:
    lines = [clean(x) for x in (text or "").splitlines() if clean(x)]
    for index, line in enumerate(lines[:4]):
        match = re.fullmatch(r"(\d{1,3})%", line)
        if match:
            rest = lines[index + 1 :]
            return int(match.group(1)), " ".join(rest)
    if lines and re.fullmatch(r"\d{1,3}%", lines[0]):
        return int(lines[0].strip("%")), " ".join(lines[1:])
    return default, " ".join(lines)


def parse_audio_rating(text: str, default: int = 100) -> int:
    match = re.search(r"（(\d{1,3})%）", text or "")
    return int(match.group(1)) if match else default


# ---------------------------------------------------------------- catalog


def chat_descriptions() -> dict[str, tuple[int, str]]:
    path = SRC / "evidence" / "chat-catalog-2.json"
    if not path.exists():
        return {}
    text = read_json(path).get("observation", {}).get("text", "")
    lines = [line.strip() for line in text.split("\n")]
    found: dict[str, tuple[int, str]] = {}
    for index, line in enumerate(lines):
        match = re.match(r'.*button "(.+?) (\d{2,3})%"', line)
        if not match:
            continue
        name = match.group(1).strip()
        rating = int(match.group(2))
        for next_index in range(index + 1, min(index + 4, len(lines))):
            next_match = re.match(r'.*button "(.+)"', lines[next_index])
            if not next_match:
                continue
            description = next_match.group(1).strip()
            if len(description) > 20 and not description.startswith("置顶"):
                found[name] = (rating, description)
                break
    return found


def build_catalog() -> list[dict[str, Any]]:
    register = read_json(SRC / "feature-register.json")
    models = register["models"]
    chat_desc = chat_descriptions()
    image_research = read_json(SRC / "evidence" / "image-research.json")
    video_supplement = read_json(SRC / "media-video-supplement.json")
    audio_supplement = read_json(SRC / "media-audio-supplement.json")

    image_desc = {
        clean(item["name"]): clean(item.get("description", ""))
        for item in image_research["catalog"]
    }
    video_desc = {
        clean(item["name"]): clean(item.get("catalog_description", ""))
        for item in video_supplement["models"]
    }
    audio_card = {}
    for feature in audio_supplement["features"]:
        if feature["id"] == "audio.card.copy.diffs":
            fields = feature.get("fields_options", {})
            if isinstance(fields, dict):
                audio_card = fields

    audio_desc = {
        "Suno 音乐生成 6": audio_card.get(
            "Suno6",
            "Suno V6 音乐生成，输入歌词与风格描述即可生成歌曲或纯音乐。",
        ),
        "Suno 音乐生成 4.5": audio_card.get(
            "Suno45", "Suno V4.5 音乐生成，支持纯音乐、续写与 K 歌字幕。"
        ),
        "海螺 音乐生成 2.5+": audio_card.get(
            "Hailuo25plus", "海螺音乐生成 2.5+，歌曲与纯音乐双模式。"
        ),
        "海螺 音乐生成 2.5": audio_card.get(
            "Hailuo25", "海螺音乐生成 2.5，支持多风格混合与 AI 歌词创作。"
        ),
        "海螺 语音克隆 2.8": audio_card.get(
            "Clone28", "上传音频复刻专属音色，支持语速、语调、情绪与音效调节。"
        ),
        "豆包 语音合成 2.0": audio_card.get(
            "Doubao20", "豆包语音合成 2.0，支持上百种精品音色与长文本合成。"
        ),
    }
    audio_ratings = {}
    for feature in audio_supplement["features"]:
        if feature["id"] == "audio.list.total":
            for raw in feature.get("fields_options", {}).get("models", []):
                match = re.match(r"(.+?)（(\d{1,3})%）", raw)
                if match:
                    audio_ratings[match.group(1)] = int(match.group(2))

    result: list[dict[str, Any]] = []
    counters = {"chat": 0, "image": 0, "video": 0, "audio": 0}
    category_map = {"聊天": "chat", "图片": "image", "视频": "video", "音频": "audio"}
    for raw_category, name, status, description_or_controls, catalog_status, evidence in models:
        category = category_map[raw_category]
        counters[category] += 1
        model_id = f"{category}-{counters[category]:03d}"
        name = clean(name)
        if category == "chat":
            rating, description = chat_desc.get(name, (100, ""))
            if not description:
                description = (
                    f"{name} 是{vendor_of(name, name)}提供的对话模型，支持长上下文、"
                    "深度思考与工具调用。演示简介按型号名称生成，原站完整介绍未采集。"
                )
            description = clean(description)
            guide = (
                f"核心能力：{description[:120]} "
                "演示提示：附件、联网搜索、生成卡片与记忆均使用本地模拟。"
            )
            source = "chat-catalog-2.json; feature-register.json"
        elif category == "image":
            raw = image_desc.get(name, "")
            rating, description = parse_rating(raw, 100)
            if not description:
                rating, description = 100, clean(raw)
            description = description or f"{name} 图像生成模型（演示简介）。"
            guide = (
                "推荐按「主体 + 场景 + 风格 + 光线 + 氛围」写提示词；"
                "参考图数量与条件参数以本型号表单为准。"
            )
            source = "evidence/image-research.json"
        elif category == "video":
            raw = video_desc.get(name, "")
            rating, description = parse_rating(raw, 100)
            description = description or f"{name} 视频生成模型（演示简介）。"
            guide = (
                "描述主体、动作、镜头与氛围；首帧/尾帧、参考素材槽位随型号变化，"
                "未枚举候选按本地演示配置提供。"
            )
            source = "media-video-research.json; feature-register.json"
        else:
            description = clean(audio_desc.get(name, "")) or f"{name} 音频模型（演示简介）。"
            rating = audio_ratings.get(name, 100)
            guide = "音乐模型可用歌词与风格描述；语音模型需选择音色，克隆模型需上传复刻音频。"
            source = "media-audio-supplement.json; media.json"

        result.append(
            {
                "id": model_id,
                "name": name,
                "category": category,
                "vendor": vendor_of(name, description),
                "description": description,
                "rating": rating,
                "badge": ("NEW" if counters[category] <= 3 and rating >= 95 else None),
                "guide": guide,
                "source": source,
            }
        )

    # Explicit NEW badges matching the source list where they were observed.
    new_names = {
        "千问 4 Max",
        "豆包 Seed 2.1 Pro",
        "Kimi K2.7 Code",
        "纳米香蕉 Pro",
        "SD 2.5 满血版",
        "Vidu Q4 Preview",
        "万相 3.0",
        "Suno 音乐生成 4.5",
        "TT Image 2.6",
    }
    for item in result:
        if item["name"] in new_names:
            item["badge"] = "NEW"
    return result


CATALOG = build_catalog()
catalog_json = ts(CATALOG)
(OUT / "catalog.ts").write_text(
    "import type { ModelInfo } from '../types'\n\n"
    "/** 143 models from feature-register.json models[] (40 chat / 24 image / 73 video / 6 audio). */\n"
    f"export const MODELS: ModelInfo[] = {catalog_json}\n\n"
    "export const VENDORS = Array.from(new Set(MODELS.map((item) => item.vendor)))\n",
    encoding="utf-8",
)

# ---------------------------------------------------------------- features

MODULE_ACCEPTANCE = {
    "目录与导航": ["A2"],
    "我的模型": ["A2"],
    "聊天基础": ["A4"],
    "消息与产物": ["A5"],
    "单轮消息列表": ["A7"],
    "历史会话": ["A6"],
    "附件与资产": ["A8"],
    "文本资产": ["A9"],
    "渠道选择": ["A10"],
    "高级设置": ["A11"],
    "长期记忆": ["A12"],
    "技能广场": ["A13"],
    "图片生成": ["A14", "A15"],
    "图片参数": ["A14"],
    "图片任务": ["A15"],
    "视频生成": ["A16", "A17"],
    "视频参数": ["A16"],
    "视频任务": ["A17"],
    "视频运镜": ["A17"],
    "音频参数": ["A18", "A19"],
    "音色克隆": ["A19"],
    "音色选择": ["A19"],
    "音视频处理": ["A20"],
    "思维导图": ["A21"],
    "图表": ["A21"],
    "网页生成": ["A21"],
    "生成文档": ["A21"],
    "聊天型号差异": ["A4"],
    "聊天生命周期": ["A22"],
    "多模态生命周期": ["A22"],
    "跨端与权限": ["A3", "A8"],
}

FEATURES = []
for index, feature in enumerate(read_json(SRC / "feature-register.json")["features"]):
    module = feature["module"]
    FEATURES.append(
        {
            "id": feature["id"],
            "sourceId": feature.get("source_id", ""),
            "module": module,
            "function": clean(feature["function"]),
            "entry": clean(feature.get("entry", "")),
            "verification": clean(feature.get("verification", "")),
            "gap": clean(feature.get("gap", "")),
            "evidence": feature.get("evidence", []),
            "acceptance": MODULE_ACCEPTANCE.get(module, ["A23"]),
            "spec": f"specs/llm-demo/spec.md §{feature['id']}",
            "index": index,
        }
    )

features_json = ts(FEATURES)
(OUT / "features.ts").write_text(
    "import type { FeatureTrace } from '../types'\n\n"
    "/** All 1056 source records. Full original JSON is served at /llm-demo/feature-register.json. */\n"
    f"export const FEATURES: FeatureTrace[] = {features_json}\n\n"
    "export const FEATURE_MODULE_COUNTS = FEATURES.reduce<Record<string, number>>(\n"
    "  (counts, feature) => {\n"
    "    counts[feature.module] = (counts[feature.module] ?? 0) + 1\n"
    "    return counts\n"
    "  },\n"
    "  {}\n"
    ")\n",
    encoding="utf-8",
)

# ---------------------------------------------------------------- issues

ISSUES = [
    {
        "id": item[0],
        "title": item[1],
        "statement": item[2],
        "handling": item[3],
        "source": item[4],
    }
    for item in read_json(SRC / "feature-register.json")["issues"]
]
issues_json = ts(ISSUES)
(OUT / "issues.ts").write_text(
    "import type { SourceIssue } from '../types'\n\n"
    f"export const ISSUES: SourceIssue[] = {issues_json}\n",
    encoding="utf-8",
)

# ---------------------------------------------------------------- image forms

image_research = read_json(SRC / "evidence" / "image-research.json")
images = [item for item in CATALOG if item["category"] == "image"]
image_configs = []

FIELD_KEYS = {
    "数量": "count",
    "模型版本": "version",
    "图片比例": "ratio",
    "画面宽高比": "ratio",
    "画幅比例": "ratio",
    "分辨率": "resolution",
    "画质": "quality",
    "图片质量": "quality",
    "复杂度": "complexity",
    "输出格式": "format",
    "图片格式": "format",
    "背景": "background",
    "透明背景": "transparent",
    "审核强度": "moderation",
    "联网搜索": "webSearch",
    "思考等级": "thinking",
    "模型风格": "styleMode",
    "质量": "mjQuality",
    "风格化": "stylization",
    "混乱度": "chaos",
    "风格": "style",
    "提示词优化": "promptOptimize",
    "质量模式": "qualityMode",
}

for model_index, model in enumerate(images):
    menu_entry = next(
        (item for item in image_research["menus"] if clean(item["name"]) == model["name"]),
        None,
    )
    fields = []
    if menu_entry:
        for menu in menu_entry.get("menus", []):
            lines = [clean(line) for line in menu.get("popup", "").split("\n") if clean(line)]
            if len(lines) < 2:
                continue
            label = lines[0]
            hint = lines[1] if len(lines) > 1 else ""
            options = []
            for option in lines[2:]:
                if option in ("确定",):
                    continue
                if option not in options:
                    options.append(option)
            if not options:
                continue
            key = FIELD_KEYS.get(label)
            if key is None:
                key = f"field{len(fields) + 1}"
            if any(field["key"] == key for field in fields):
                key = f"{key}_{len(fields) + 1}"
            current = clean(menu.get("label", ""))
            if current and current not in options:
                options.insert(0, current)
            kind = "select"
            if key == "count":
                kind = "count"
            elif key in ("webSearch", "transparent", "promptOptimize"):
                kind = "switch"
            if label == "透明背景":
                kind = "switch"
            fields.append(
                {
                    "key": key,
                    "label": label,
                    "kind": kind,
                    "options": options,
                    "defaultValue": current or options[0],
                    "hint": hint,
                    "evidence": "observed",
                }
            )

    ratio_field = next((field for field in fields if field["key"] == "ratio"), None)
    format_field = next((field for field in fields if field["key"] == "format"), None)
    resolution_field = next(
        (field for field in fields if field["key"] == "resolution"), None
    )
    special = []
    if ratio_field and "自定义比例" in ratio_field["options"]:
        special.append("custom-ratio")
        fields.append(
            {
                "key": "ratioWidth",
                "label": "自定义比例宽",
                "kind": "number",
                "options": [],
                "defaultValue": "7",
                "min": 0,
                "step": 1,
                "evidence": "observed",
                "when": {"key": "ratio", "values": ["自定义比例"]},
            }
        )
        fields.append(
            {
                "key": "ratioHeight",
                "label": "自定义比例高",
                "kind": "number",
                "options": [],
                "defaultValue": "3",
                "min": 0,
                "step": 1,
                "evidence": "observed",
                "when": {"key": "ratio", "values": ["自定义比例"]},
            }
        )
    if format_field and any("GIF" in option for option in format_field["options"]):
        special.append("gif")
        fields.extend(
            [
                {
                    "key": "gifFrames",
                    "label": "GIF 帧数",
                    "kind": "select",
                    "options": ["4 帧", "6 帧", "9 帧", "12 帧", "16 帧"],
                    "defaultValue": "9 帧",
                    "hint": "默认 9 帧；候选来自已实测菜单，部分渠道固定 9 帧。",
                    "evidence": "observed",
                    "when": {"key": "format", "values": ["GIF 动图"]},
                },
                {
                    "key": "gifInterval",
                    "label": "每帧时长",
                    "kind": "select",
                    "options": ["100 毫秒", "200 毫秒", "300 毫秒", "500 毫秒", "1000 毫秒"],
                    "defaultValue": "200 毫秒",
                    "hint": "默认 200 毫秒；部分渠道固定 200 毫秒。",
                    "evidence": "observed",
                    "when": {"key": "format", "values": ["GIF 动图"]},
                },
            ]
        )
        if ratio_field:
            ratio_field["disabledWhen"] = {"key": "format", "values": ["GIF 动图"]}
        if resolution_field:
            resolution_field["disabledWhen"] = {
                "key": "format",
                "values": ["GIF 动图"],
            }

    reference_max = 10
    match = re.search(r"最多\s*(\d+)\s*张参考图", model["description"])
    if match:
        reference_max = int(match.group(1))
    else:
        match = re.search(r"(\d+)\s*[-~至]\s*(\d+)\s*张参考图", model["description"])
        if match:
            reference_max = int(match.group(2))

    image_configs.append(
        {
            "modelId": model["id"],
            "fields": fields,
            "referenceMax": reference_max,
            "special": special,
            "source": model["source"],
        }
    )

image_configs_by_id = {
    item["modelId"]: {key: value for key, value in item.items() if key != "modelId"}
    for item in image_configs
}
image_configs_json = ts(image_configs_by_id)
(OUT / "image-models.ts").write_text(
    "import type { ImageModelConfig } from '../types'\n\n"
    "/** 24 image forms transcribed from evidence/image-research.json menus. */\n"
    f"export const IMAGE_MODEL_CONFIGS: Record<string, ImageModelConfig> = {image_configs_json}\n",
    encoding="utf-8",
)

# ---------------------------------------------------------------- video forms

video_supplement = read_json(SRC / "media-video-supplement.json")
video_research = read_json(SRC / "evidence" / "media-video-research.json")
videos = [item for item in CATALOG if item["category"] == "video"]
video_configs = {}
MODE_VALUES = {
    "文生",
    "参考生",
    "首尾帧",
    "全能参考",
    "首帧",
    "尾帧",
    "图生",
    "视频参考",
    "数字人",
    "动作控制",
    "角色替换",
    "超分",
    "音乐MV",
    "解说漫",
    "视频编辑",
    "视频续写",
    "延长",
    "自动",
}
VERSION_VALUES = {"快速", "标准", "高清", "极速", "自动", "满血", "std", "pro"}


def flow_of(name: str, description: str) -> str:
    if "数字人" in name:
        return "digital-human"
    if "动作控制" in name:
        return "motion"
    if "换人" in name or "角色替换" in name:
        return "replace"
    if "超分" in name:
        return "upscale"
    if "音乐MV" in name:
        return "mv"
    if "解说漫" in name or "漫剧" in name:
        return "drama"
    if "视频编辑" in name:
        return "edit"
    if "续写" in name or "延长" in name or "延长" in description:
        return "extend"
    if "首尾帧" in name or "首帧" in name:
        return "first-last"
    if "全能参考" in name or "Omni" in name:
        return "omni"
    if "参考生" in name:
        return "reference"
    if "文生" in name or "文生视频" in name:
        return "text"
    if "视频参考" in name:
        return "omni"
    return "reference"


def materials_of(flow: str, name: str, description: str) -> list[dict[str, Any]]:
    max_ref = 9
    match = re.search(r"(\d+)\s*[-~]\s*(\d+)\s*张参考图", description)
    if match:
        max_ref = int(match.group(2))
    if "30 图" in description or "30张" in description:
        max_ref = 30
    base = [
        {"key": "firstFrame", "label": "首帧", "accept": "image", "max": 1, "required": False},
        {"key": "lastFrame", "label": "尾帧", "accept": "image", "max": 1, "required": False},
        {"key": "referenceImage", "label": "参考图", "accept": "image", "max": max_ref, "required": False},
        {"key": "referenceVideo", "label": "参考视频", "accept": "video", "max": 3, "required": False},
        {"key": "referenceAudio", "label": "参考音频", "accept": "audio", "max": 1, "required": False},
    ]
    if flow == "text":
        return []
    if flow == "reference":
        return [base[2]]
    if flow == "first-last":
        return [base[0], base[1]]
    if flow == "omni":
        return [base[2], base[3], base[4]]
    if flow == "digital-human":
        return [
            {**base[0], "label": "数字人图片", "required": True},
            {**base[4], "label": "配音音频", "required": True},
        ]
    if flow == "motion":
        return [{**base[0], "label": "角色图片", "required": True}, {**base[3], "label": "动作视频", "max": 1, "required": True}]
    if flow == "replace":
        return [{**base[0], "label": "人物图片", "required": True}, {**base[3], "label": "目标视频", "max": 1, "required": True}]
    if flow == "upscale":
        return [{**base[3], "label": "待超分视频", "max": 1, "required": True}]
    if flow == "mv":
        return [{**base[2], "label": "人物/风格参考图", "max": 7}, {**base[4], "label": "歌曲音频", "required": True}]
    if flow == "drama":
        return [{**base[2], "label": "角色/场景/道具参考", "max": 10}]
    if flow == "edit":
        return [{**base[3], "label": "原视频", "max": 1, "required": True}, {**base[2], "label": "参考图", "max": 4}]
    if flow == "extend":
        return [{**base[3], "label": "首段视频", "max": 1, "required": True}, {**base[1], "label": "可选尾帧"}]
    return [base[2]]


def mode_options(flow: str) -> list[str]:
    return {
        "text": ["文生"],
        "reference": ["参考生"],
        "first-last": ["首帧", "首尾帧"],
        "omni": ["全能参考"],
        "digital-human": ["数字人"],
        "motion": ["动作控制"],
        "replace": ["角色替换"],
        "upscale": ["超分"],
        "mv": ["音乐MV"],
        "drama": ["解说漫"],
        "edit": ["视频编辑"],
        "extend": ["视频续写"],
    }.get(flow, ["文生", "参考生"])


for index, model in enumerate(videos):
    supplement = next(
        (item for item in video_supplement["models"] if clean(item["name"]) == model["name"]),
        None,
    )
    form = next(
        (item for item in video_research["forms"] if clean(item["name"]) == model["name"]),
        None,
    )
    controls = [clean(item.get("text", "")) for item in (form or {}).get("controls", [])]
    controls = [item for item in controls if item]
    aria = [clean(item.get("aria", "")) for item in (form or {}).get("controls", [])]
    desc = model["description"]
    flow = flow_of(model["name"], desc)
    count = next((item for item in controls if re.fullmatch(r"\d+条", item)), "1条")
    mode = next((item for item in controls if item in MODE_VALUES), mode_options(flow)[0])
    duration = next((item for item in controls if re.fullmatch(r"\d+秒", item)), "")
    aspect = next((item for item in controls if re.fullmatch(r"\d+:\d+", item)), "")
    resolution = next(
        (item for item in controls if re.fullmatch(r"\d+P(?:/高帧率)?", item, re.I)),
        "",
    )
    version = next(
        (item for item in controls if item in VERSION_VALUES and item not in (mode, aspect)),
        "",
    )
    if not aspect:
        aspect_match = re.search(r"(\d+:\d+)", desc)
        aspect = aspect_match.group(1) if aspect_match else "16:9"
    if not resolution:
        res_match = re.search(r"(\d{3,4}p)", desc, re.I)
        resolution = res_match.group(1) if res_match else "720p"
    if not duration:
        duration_match = re.search(r"(\d+)[~-](\d+)秒", desc)
        duration = f"{duration_match.group(1)}秒" if duration_match else "5秒"
    duration_max = 15
    range_match = re.search(r"(\d+)[~-](\d+)秒", desc)
    if range_match:
        duration_max = int(range_match.group(2))
    duration_options = ["4秒", "5秒", "8秒", "10秒", "15秒"]
    if duration_max >= 30:
        duration_options.append("30秒")
    if duration and duration not in duration_options:
        duration_options.insert(0, duration)

    fields = [
        {
            "key": "count",
            "label": "数量",
            "kind": "select",
            "options": ["1条", "2条", "3条", "4条"],
            "defaultValue": count,
            "evidence": "observed",
        },
        {
            "key": "mode",
            "label": "生成模式",
            "kind": "select",
            "options": mode_options(flow),
            "defaultValue": mode,
            "evidence": "observed",
        },
    ]
    if version:
        fields.append(
            {
                "key": "version",
                "label": "版本/质量",
                "kind": "select",
                "options": list(dict.fromkeys([version, "快速", "标准", "高清", "自动"])),
                "defaultValue": version,
                "hint": "当前值来自原站表单；未枚举候选以演示配置补齐。",
                "evidence": "observed",
            }
        )
    if flow != "upscale":
        fields.extend(
            [
                {
                    "key": "duration",
                    "label": "视频时长",
                    "kind": "select",
                    "options": duration_options,
                    "defaultValue": duration,
                    "hint": "原站已记录当前值与型号说明；完整候选未枚举。",
                    "evidence": "observed",
                },
                {
                    "key": "aspect",
                    "label": "画幅比例",
                    "kind": "select",
                    "options": list(
                        dict.fromkeys([aspect, "16:9", "9:16", "1:1", "4:3", "3:4", "自适应"])
                    ),
                    "defaultValue": aspect,
                    "evidence": "observed",
                },
                {
                    "key": "resolution",
                    "label": "分辨率",
                    "kind": "select",
                    "options": list(
                        dict.fromkeys(
                            [resolution, "480p", "720p", "1080p"]
                            + (["2K"] if "2K" in desc else [])
                        )
                    ),
                    "defaultValue": resolution,
                    "evidence": "observed",
                },
            ]
        )
    fields.append(
        {
            "key": "prompt",
            "label": "提示词",
            "kind": "text",
            "options": [],
            "defaultValue": "",
            "evidence": "observed",
        }
    )

    video_configs[model["id"]] = {
        "flow": flow,
        "fields": fields,
        "materials": materials_of(flow, model["name"], desc),
        "camera": any("运镜" in item for item in aria) or "运镜" in desc,
        "notes": [
            clean(model["description"])[:260],
            "未枚举候选明确为本地演示配置；提交任务后使用本地样例视频。",
        ],
        "source": "media-video-research.json; media-video-supplement.json",
    }

video_configs_json = ts(video_configs)
(OUT / "video-models.ts").write_text(
    "import type { VideoModelConfig } from '../types'\n\n"
    "/** 73 video forms mapped from media-video-research.json controls. */\n"
    f"export const VIDEO_MODEL_CONFIGS: Record<string, VideoModelConfig> = {video_configs_json}\n",
    encoding="utf-8",
)

# ---------------------------------------------------------------- audio forms


def find_audio(feature_id: str) -> dict[str, Any]:
    for feature in read_json(SRC / "media-audio-supplement.json")["features"]:
        if feature["id"] == feature_id:
            fields = feature.get("fields_options")
            return fields if isinstance(fields, dict) else {}
    return {}


def audio_field(
    key: str, label: str, options: list[str], default: str, hint: str = "", kind: str = "select"
) -> dict[str, Any]:
    return {
        "key": key,
        "label": label,
        "kind": kind,
        "options": options,
        "defaultValue": default,
        "hint": hint,
        "evidence": "observed",
    }


suno6 = find_audio("audio.suno6.version")
suno6_mode = find_audio("audio.suno6.mode")
suno6_gender = find_audio("audio.suno6.gender")
suno45 = find_audio("audio.suno45.version")
suno45_mode = find_audio("audio.suno45.mode")
suno45_gender = find_audio("audio.suno45.gender")
suno45_rate = find_audio("audio.suno45.samplerate")
suno45_bitrate = find_audio("audio.suno45.bitrate")
hailuo_mode = find_audio("audio.hailuo25.mode")
hailuo_rate = find_audio("audio.hailuo25.samplerate")
hailuo_bitrate = find_audio("audio.hailuo25.bitrate")
clone_speed = find_audio("audio.clone28.speed")
clone_tone = find_audio("audio.clone28.tone")
clone_emotion = find_audio("audio.clone28.emotion")
clone_effect = find_audio("audio.clone28.soundeffect")
clone_quality = find_audio("audio.clone28.quality")
doubao_speed = find_audio("audio.doubao.speed")
doubao_emotion = find_audio("audio.doubao.emotion")
doubao_format = find_audio("audio.doubao.format")

count_field = audio_field(
    "count",
    "数量",
    ["1条", "3条", "5条", "10条", "20条", "50条"],
    "1条",
    "选择生成内容的数量；自定义数量需输入后确认。",
)

audio_configs = {}
for model in [item for item in CATALOG if item["category"] == "audio"]:
    name = model["name"]
    if name == "Suno 音乐生成 6":
        kind = "music"
        fields = [
            count_field,
            audio_field("version", "模型版本", suno6.get("options", []), suno6.get("default", "V6（推荐）"), suno6.get("hint", "")),
            audio_field("mode", "生成模式", suno6_mode.get("options", []), suno6_mode.get("default_per_media_json", "歌曲模式"), suno6_mode.get("hint", "")),
            audio_field("gender", "声音性别", suno6_gender.get("options", []), suno6_gender.get("default", "自动"), suno6_gender.get("hint", "")),
        ]
        lyrics = True
    elif name == "Suno 音乐生成 4.5":
        kind = "music"
        fields = [
            count_field,
            audio_field("version", "模型版本", suno45.get("options", []), suno45.get("default", "V4.5 最新（推荐）"), suno45.get("hint", "")),
            audio_field("mode", "生成模式", suno45_mode.get("options", []), suno45_mode.get("current", "歌曲模式")),
            audio_field("gender", "声音性别", suno45_gender.get("options", []), suno45_gender.get("default", "自动"), suno45_gender.get("hint", "")),
            audio_field("sampleRate", "采样率", suno45_rate.get("options", []), suno45_rate.get("default", "44100 Hz（CD 品质）"), suno45_rate.get("hint", "")),
            audio_field("bitrate", "比特率", suno45_bitrate.get("options", []), suno45_bitrate.get("default", "192 kbps（推荐）"), suno45_bitrate.get("hint", "")),
        ]
        lyrics = True
    elif name in ("海螺 音乐生成 2.5+", "海螺 音乐生成 2.5"):
        kind = "music"
        plus = name.endswith("+")
        fields = [
            count_field,
            audio_field("mode", "生成模式", hailuo_mode.get("options", []), hailuo_mode.get("current", "歌曲模式"), hailuo_mode.get("hint", "")),
            audio_field("sampleRate", "采样率", hailuo_rate.get("options", []), hailuo_rate.get("default", "44100")),
            audio_field("bitrate", "比特率", hailuo_bitrate.get("options", []), hailuo_bitrate.get("default", "256000")),
        ]
        if plus:
            fields[1]["hint"] = "选择歌曲模式或纯音乐模式；纯音乐模式无需歌词。"
        lyrics = True
    elif name == "海螺 语音克隆 2.8":
        kind = "tts"
        fields = [
            count_field,
            audio_field("speed", "语速", clone_speed.get("options", []), clone_speed.get("default", "1.0x"), clone_speed.get("hint", "")),
            audio_field("tone", "语调", clone_tone.get("options", []), clone_tone.get("default", "标准"), clone_tone.get("hint", "")),
            audio_field("emotion", "情绪", clone_emotion.get("options", []), clone_emotion.get("default", "自动"), clone_emotion.get("hint", "")),
            audio_field("soundEffect", "音效", clone_effect.get("options", []), clone_effect.get("default", "无"), clone_effect.get("hint", "")),
            audio_field("quality", "质量", clone_quality.get("options", []), clone_quality.get("default", "极速 Turbo"), clone_quality.get("hint", "")),
        ]
        lyrics = False
    else:
        kind = "tts"
        fields = [
            count_field,
            audio_field("speed", "语速", doubao_speed.get("options", []), doubao_speed.get("default", "1.0x")),
            audio_field("emotion", "情感", doubao_emotion.get("options", []), doubao_emotion.get("default", "自动"), doubao_emotion.get("hint", "")),
            audio_field("format", "音频格式", doubao_format.get("options", []), doubao_format.get("default", "MP3"), doubao_format.get("hint", "")),
        ]
        lyrics = False

    audio_configs[model["id"]] = {
        "kind": kind,
        "fields": fields,
        "lyrics": lyrics,
        "voicePicker": name in ("豆包 语音合成 2.0", "海螺 语音克隆 2.8"),
        "clone": name == "海螺 语音克隆 2.8",
        "notes": [
            model["description"][:300],
            "音频均来自本地演示样例，不调用真实生成服务。",
        ],
        "source": model["source"],
    }

audio_configs_json = ts(audio_configs)
(OUT / "audio-models.ts").write_text(
    "import type { AudioModelConfig } from '../types'\n\n"
    "/** 6 audio forms mapped from media-audio-supplement.json. */\n"
    f"export const AUDIO_MODEL_CONFIGS: Record<string, AudioModelConfig> = {audio_configs_json}\n",
    encoding="utf-8",
)

print("catalog", len(CATALOG), "features", len(FEATURES), "issues", len(ISSUES))
print("image", len(image_configs), "video", len(video_configs), "audio", len(audio_configs))

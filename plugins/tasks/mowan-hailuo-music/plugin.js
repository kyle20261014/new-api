// MiniMax Hailuo Music 2.5 / 2.5+ generation task plugin for Mowan AI Workspace (A15).
// Supports vocal song mode (with lyrics + style prompt) and instrumental mode (style prompt only),
// plus both direct vendor upstream and downstream New API gateway routing.
const MODELS = ["music-2.5", "music-2.5-plus", "music-2.5+"];
const MAX_MUSIC_COUNT = 10;
const ALLOWED_SAMPLE_RATES = [16000, 24000, 32000, 44100, 48000];
const ALLOWED_BITRATES = [64000, 128000, 192000, 256000];

const SONG_UNIT_LABEL = {
  en: "song",
  zh: "首",
  "zh-TW": "首",
  fr: "chanson",
  ja: "曲",
  ru: "трек",
  vi: "bài",
};

const MUSIC_USAGE_SCHEMA = {
  songs: {
    type: "number",
    unit: "count",
    unitLabel: SONG_UNIT_LABEL,
    description: {
      en: "Music generation unit price",
      zh: "音乐生成单价",
    },
  },
  mode: {
    enum: ["vocal", "instrumental"],
    enumLabels: {
      vocal: { en: "Vocal song", zh: "歌曲模式" },
      instrumental: { en: "Instrumental", zh: "纯音乐模式" },
    },
    description: {
      en: "Music generation mode",
      zh: "音乐生成模式",
    },
  },
};

export const meta = {
  apiVersion: 1,
  key: "mowan-hailuo-music",
  name: "Hailuo Music",
  icon: "Hailuo.Color",
  description: {
    en: "MiniMax Hailuo Music 2.5 and 2.5+ vocal song and instrumental generation",
    zh: "MiniMax 海螺音乐 2.5 与 2.5+ 歌曲及纯音乐生成",
  },
  version: "1.0.0",
  author: { name: "Mowan AI" },
  models: MODELS,
  fetchMode: "per_task",
  upstreams: ["vendor", "new_api"],
  usageSchema: MUSIC_USAGE_SCHEMA,
  usageExamples: [
    { label: "Music 2.5 · 1 song (vocal)", facts: { songs: 1, mode: "vocal" } },
    { label: "Music 2.5 · 1 song (instrumental)", facts: { songs: 1, mode: "instrumental" } },
  ],
  routes: [
    {
      method: "POST",
      path: "/v1/music_generation",
      type: "submit",
      decode: "createTask",
      render: "taskCreated",
      models: MODELS,
    },
    {
      method: "GET",
      path: "/v1/query/music_generation",
      type: "query",
      taskIdParam: "task_id",
      render: "taskStatus",
    },
  ],
  protocols: [{ name: "openai_responses", supports: ["stream", "sync", "background"] }],
};

function trimmed(value) {
  return String(value || "").trim();
}

function plainObject(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

function viaGateway(ctx) {
  return Boolean(ctx.upstream && ctx.upstream.kind === "new_api");
}

function apiRoot(ctx) {
  return ctx.baseUrl + (viaGateway(ctx) ? "/mowan-hailuo-music" : "");
}

function normalizeCount(raw) {
  if (raw === undefined || raw === null || raw === "") return 1;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > MAX_MUSIC_COUNT) {
    throw new Error("count must be an integer between 1 and " + MAX_MUSIC_COUNT);
  }
  return n;
}

function normalizeAudioSetting(raw) {
  const src = plainObject(raw) || {};
  const sampleRate = src.sample_rate === undefined || src.sample_rate === null ? 44100 : Number(src.sample_rate);
  const bitrate = src.bitrate === undefined || src.bitrate === null ? 256000 : Number(src.bitrate);
  const format = trimmed(src.format || "mp3").toLowerCase();
  if (!ALLOWED_SAMPLE_RATES.includes(sampleRate)) {
    throw new Error("sample_rate must be one of " + ALLOWED_SAMPLE_RATES.join(", "));
  }
  if (!ALLOWED_BITRATES.includes(bitrate)) {
    throw new Error("bitrate must be one of " + ALLOWED_BITRATES.join(", "));
  }
  if (!["mp3", "wav", "pcm"].includes(format)) {
    throw new Error("format must be mp3, wav, or pcm");
  }
  return { sample_rate: sampleRate, bitrate: bitrate, format: format };
}

function normalizeMode(req) {
  const rawMode = trimmed(req.mode).toLowerCase();
  if (req.make_instrumental === true || req.instrumental === true || rawMode === "instrumental") {
    return "instrumental";
  }
  return "vocal";
}

function normalizeRequest(ctx) {
  const req = plainObject(ctx.requestBody) || {};
  const model = trimmed(ctx.upstreamModel || ctx.model || req.model || "music-2.5");
  const mode = normalizeMode(req);
  const prompt = trimmed(req.prompt || req.style || req.gpt_description_prompt);
  const lyrics = trimmed(req.lyrics);
  const title = trimmed(req.title);
  const count = normalizeCount(req.count !== undefined ? req.count : req.n);
  const audioSetting = normalizeAudioSetting(
    req.audio_setting || {
      sample_rate: req.sample_rate,
      bitrate: req.bitrate,
      format: req.format,
    }
  );

  if (mode === "instrumental") {
    if (!prompt) throw new Error("style prompt is required for instrumental mode");
  } else {
    if (!lyrics && !prompt) throw new Error("lyrics or style prompt is required");
  }

  const outbound = {
    model: model,
    is_instrumental: mode === "instrumental",
    audio_setting: audioSetting,
  };
  if (prompt) outbound.prompt = prompt;
  if (mode !== "instrumental") outbound.lyrics = lyrics || prompt;
  if (title) outbound.title = title;
  if (count > 1) outbound.count = count;

  return {
    model: model,
    mode: mode,
    count: count,
    action: mode === "instrumental" ? "music_instrumental" : "music_vocal",
    outbound: outbound,
  };
}

function responsesText(req) {
  const texts = [];
  const input = req.input;
  if (typeof input === "string") texts.push(input);
  else if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item === "string") {
        texts.push(item);
        continue;
      }
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const content = item.content === undefined ? [item] : Array.isArray(item.content) ? item.content : [item.content];
      for (const part of content) {
        if (typeof part === "string") {
          texts.push(part);
          continue;
        }
        if (!part || typeof part !== "object" || Array.isArray(part)) continue;
        if (["input_text", "text"].includes(part.type) && typeof part.text === "string") texts.push(part.text);
      }
    }
  }
  return texts
    .filter(function (text) {
      return trimmed(text);
    })
    .join("\n");
}

function artifactData(ctx) {
  const data = plainObject(ctx && ctx.data) || {};
  if (plainObject(data.data) && (data.data.audio || data.data.audio_url || Array.isArray(data.data.tracks))) {
    return data.data;
  }
  return data;
}

function extractTrackUrls(data) {
  const urls = [];
  if (Array.isArray(data.tracks)) {
    for (const track of data.tracks) {
      const u = trimmed(track && (track.audio_url || track.url));
      if (u) urls.push(u);
    }
  }
  const single = trimmed(
    data.audio_url || (plainObject(data.audio) && data.audio.url) || (typeof data.audio === "string" && /^https?:\/\//i.test(data.audio) ? data.audio : "")
  );
  if (single && !urls.includes(single)) urls.push(single);
  return urls;
}

export function buildSubmitRequest(ctx) {
  const normalized = normalizeRequest(ctx);
  return {
    url: apiRoot(ctx) + "/v1/music_generation",
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: "Bearer " + ctx.apiKey,
    },
    body: normalized.outbound,
    action: normalized.action,
    rewriteModel: normalized.model,
  };
}

export function parseSubmitResponse(ctx, resp) {
  const body = plainObject(resp && resp.body) || {};
  const base = plainObject(body.base_resp);
  if (base && Number(base.status_code || 0) !== 0) {
    throw new Error(trimmed(base.status_msg) || "hailuo music submit failed");
  }
  const taskId = trimmed(body.task_id || body.id || (plainObject(body.data) && body.data.task_id));
  const data = artifactData({ data: body });
  const urls = extractTrackUrls(data);
  if (urls.length > 0) {
    const publicId = taskId || trimmed(ctx.publicTaskId);
    if (!publicId) throw new Error("missing task_id");
    return {
      taskId: publicId,
      taskData: body,
      immediate: { status: "SUCCESS", progress: "100%", url: urls[0] },
    };
  }
  if (!taskId) throw new Error("missing task_id");
  return { taskId: taskId, taskData: body };
}

export function extractUsage(ctx) {
  if (ctx.usagePurpose === "billing_ratios") return null;
  const normalized = normalizeRequest(ctx);
  return { songs: normalized.count, mode: normalized.mode };
}

export function buildQueryRequest(ctx) {
  const taskID = encodeURIComponent(ctx.taskId);
  return {
    url: apiRoot(ctx) + "/v1/query/music_generation?task_id=" + taskID,
    method: "GET",
    headers: {
      Accept: "application/json",
      Authorization: "Bearer " + ctx.apiKey,
    },
  };
}

export function parseTaskResult(ctx, body) {
  const payload = plainObject(body) || {};
  const base = plainObject(payload.base_resp);
  if (base && Number(base.status_code || 0) !== 0) {
    return {
      code: Number(base.status_code || 0),
      status: "FAILURE",
      progress: "100%",
      reason: trimmed(base.status_msg) || "hailuo music task failed",
    };
  }
  const rawStatus = trimmed(payload.status || (plainObject(payload.data) && payload.data.status));
  const map = {
    Preparing: "QUEUED",
    Queueing: "QUEUED",
    Queued: "QUEUED",
    queued: "QUEUED",
    Processing: "IN_PROGRESS",
    Running: "IN_PROGRESS",
    running: "IN_PROGRESS",
    Success: "SUCCESS",
    Succeeded: "SUCCESS",
    succeeded: "SUCCESS",
    Fail: "FAILURE",
    Failed: "FAILURE",
    failed: "FAILURE",
  };
  const status = map[rawStatus];
  if (!status) {
    return { status: "UNKNOWN", reason: "unrecognized status: " + rawStatus };
  }
  if (status === "SUCCESS") {
    const urls = extractTrackUrls(artifactData({ data: payload }));
    return { status: "SUCCESS", progress: "100%", url: urls[0] || "" };
  }
  if (status === "FAILURE") {
    return {
      status: "FAILURE",
      progress: "100%",
      reason: trimmed(payload.fail_reason || (plainObject(payload.error) && payload.error.message)) || "task failed",
    };
  }
  return {
    status: status,
    progress: status === "IN_PROGRESS" ? "50%" : "20%",
  };
}

export function listArtifacts(task) {
  if (task.status !== "SUCCESS") return [];
  const urls = extractTrackUrls(artifactData(task));
  return urls.map(function (_, idx) {
    return {
      key: idx === 0 ? "audio" : "audio-" + (idx + 1),
      type: "audio",
      mimeType: "audio/mpeg",
    };
  });
}

export function buildContentRequest(ctx) {
  const urls = extractTrackUrls(artifactData(ctx));
  let idx = 0;
  if (ctx.artifactKey !== "audio") {
    const match = /^audio-(\d+)$/.exec(String(ctx.artifactKey || ""));
    if (!match) throw new Error("artifact_not_found");
    idx = Number(match[1]) - 1;
  }
  const url = urls[idx];
  if (!url) throw new Error("artifact_not_found");
  return { url: url, method: ctx.clientRequest.method, credentialless: true };
}

export function extractUsageOnComplete(task, taskResult, body) {
  const data = artifactData({ data: body || {} });
  const urls = extractTrackUrls(data);
  if (urls.length === 0) return {};
  return {
    songs: Math.min(urls.length, MAX_MUSIC_COUNT),
    mode: task && task.action === "music_instrumental" ? "instrumental" : "vocal",
  };
}

function responseAudioText(ctx) {
  const artifact = ctx && ctx.artifacts && ctx.artifacts.audio;
  const url = trimmed(artifact && artifact.url);
  if (!url) return "Music generation completed.";
  const escaped = url.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return '<audio controls src="' + escaped + '"></audio>';
}

export const protocols = {
  openai_responses: {
    decodeRequest: function (ctx) {
      if (!ctx.body || ctx.body.kind !== "json") throw new Error("JSON body required");
      const req = plainObject(ctx.body.value);
      if (!req) throw new Error("request body must be an object");
      const input = responsesText(req);
      const metadata = plainObject(req.metadata) || {};
      const requestBody = Object.assign({}, metadata, {
        model: ctx.model,
        prompt: trimmed(metadata.prompt || req.prompt || input),
      });
      if (metadata.lyrics !== undefined) requestBody.lyrics = metadata.lyrics;
      if (!requestBody.prompt && !trimmed(requestBody.lyrics)) throw new Error("input is required");
      const mode = normalizeMode(requestBody);
      return {
        kind: "submit",
        model: ctx.model,
        action: mode === "instrumental" ? "music_instrumental" : "music_vocal",
        requestBody: requestBody,
      };
    },
    renderEvents: function (ctx, task, previousState) {
      const status = String(task.status || "UNKNOWN").toUpperCase();
      const value = Number(String(task.progress || "").replace("%", ""));
      const progress = Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
      const state = { status: status, progress: progress };
      if (status === "SUCCESS") {
        const events = previousState && previousState.status === status ? [] : [{ type: "output", data: responseAudioText(ctx) }];
        return { events: events, state: state, done: true };
      }
      if (status === "FAILURE") {
        return { events: [{ type: "error", code: "task_failed", message: task.fail_reason || "task failed" }], state: state, done: true };
      }
      if (previousState && previousState.status === status && previousState.progress === progress) {
        return { events: [], state: state, done: false };
      }
      const event = { type: "progress", message: status.toLowerCase() };
      if (progress !== null) event.progress = progress;
      return { events: [event], state: state, done: false };
    },
    renderFinal: function (ctx) {
      return {
        output: [
          {
            type: "message",
            status: "completed",
            role: "assistant",
            content: [{ type: "output_text", text: responseAudioText(ctx), annotations: [], logprobs: [] }],
          },
        ],
        metadata: { vendor: "mowan-hailuo-music" },
      };
    },
  },
};

export const native = {
  createTask: function (ctx) {
    if (!ctx.body || ctx.body.kind !== "json") throw new Error("JSON body required");
    const body = plainObject(ctx.body.value);
    if (!body) throw new Error("request body must be an object");
    const model = trimmed(body.model);
    if (!model) throw new Error("model is required");
    const normalized = normalizeRequest({ model: model, upstreamModel: model, requestBody: body });
    return {
      kind: "submit",
      model: model,
      action: normalized.action,
      requestBody: body,
    };
  },
  taskCreated: function (ctx, task) {
    return Object.assign({}, plainObject(task.data) || {}, {
      task_id: task.task_id,
      base_resp: { status_code: 0, status_msg: "success" },
    });
  },
  taskStatus: function (ctx, task) {
    const data = plainObject(task.data) || {};
    const statusMap = {
      NOT_START: "Queueing",
      SUBMITTED: "Queueing",
      QUEUED: "Queueing",
      IN_PROGRESS: "Processing",
      SUCCESS: "Success",
      FAILURE: "Fail",
    };
    return Object.assign({}, data, {
      task_id: task.task_id,
      status: statusMap[task.status] || "Queueing",
      fail_reason: task.fail_reason || "",
    });
  },
  error: function (ctx, error) {
    return {
      base_resp: {
        status_code: error.httpStatus || 400,
        status_msg: error.message || "music generation error",
      },
    };
  },
};

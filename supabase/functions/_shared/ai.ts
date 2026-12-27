// LaCa Coffee · module AI dùng chung (bước 21). Tách riêng để đổi nhà cung cấp AI mà không sửa function chat.
//
// Chọn nhà cung cấp bằng Secret AI_PROVIDER (mặc định "gemini"):
//   gemini : GEMINI_API_KEY (bắt buộc), GEMINI_MODEL (tuỳ chọn, mặc định bên dưới)
//   openai : OPENAI_API_KEY (bắt buộc), OPENAI_MODEL (tuỳ chọn)
// Key chỉ đọc bằng Deno.env.get trên máy chủ Supabase, không bao giờ gửi về trình duyệt.

export type Turn = { role: "user" | "assistant"; text: string };
export type AiAnswer = { reply: string; handoff: boolean; reason: string };
export interface AiProvider {
  name: string;
  generate(system: string, turns: Turn[]): Promise<string>;
}

const TIMEOUT_MS = 25_000;

async function postJson(url: string, headers: Record<string, string>, body: unknown) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
    const out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`AI ${r.status}: ${(out as any)?.error?.message ?? "lỗi không rõ"}`);
    return out as any;
  } finally {
    clearTimeout(timer);
  }
}

function gemini(key: string, model: string): AiProvider {
  // Gemini 3 mặc định "suy nghĩ" lâu trước khi trả lời → chatbox phải chờ quá lâu.
  // Chat chỉ cần trả lời nhanh: xin mức suy nghĩ thấp nhất; model nào không hỗ trợ mức đó thì thử mức kế tiếp.
  const LEVELS: (string | null)[] = [Deno.env.get("GEMINI_THINKING") || "minimal", "low", null];
  return {
    name: `gemini:${model}`,
    async generate(system, turns) {
      let lastErr: unknown;
      for (const level of LEVELS) {
        const t0 = Date.now();
        try {
          const out = await postJson(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
            { "x-goog-api-key": key },
            {
              system_instruction: { parts: [{ text: system }] },
              contents: turns.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.text }] })),
              generationConfig: {
                temperature: 0.4, maxOutputTokens: 900, responseMimeType: "application/json",
                ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}),
              },
            },
          );
          const parts = (out?.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p?.thought);
          const text = parts.map((p: any) => p?.text ?? "").join("").trim();
          if (!text) throw new Error(`AI không trả nội dung (${out?.candidates?.[0]?.finishReason ?? out?.promptFeedback?.blockReason ?? "không rõ"})`);
          console.log(`[ai] ${model} · thinking=${level ?? "mặc định"} · ${Date.now() - t0}ms · OK`);
          return text;
        } catch (e) {
          lastErr = e;
          console.warn(`[ai] ${model} · thinking=${level ?? "mặc định"} · ${Date.now() - t0}ms · ${(e as Error).message}`);
          // chỉ thử mức khác khi Google báo tham số không hợp lệ (400); lỗi key / hết lượt / quá giờ thì dừng luôn
          if (!/AI 400/.test(String((e as Error).message))) throw e;
        }
      }
      throw lastErr;
    },
  };
}

function openai(key: string, model: string): AiProvider {
  return {
    name: `openai:${model}`,
    async generate(system, turns) {
      const out = await postJson("https://api.openai.com/v1/chat/completions", { Authorization: `Bearer ${key}` }, {
        model, temperature: 0.4, response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, ...turns.map((t) => ({ role: t.role, content: t.text }))],
      });
      const text = String(out?.choices?.[0]?.message?.content ?? "").trim();
      if (!text) throw new Error("AI không trả nội dung");
      return text;
    },
  };
}

/** Nhà cung cấp đang cấu hình, hoặc null nếu chưa có key (khi đó function chat chuyển khách cho nhân viên). */
export function getProvider(): AiProvider | null {
  const p = (Deno.env.get("AI_PROVIDER") || "gemini").toLowerCase();
  if (p === "openai") {
    const k = Deno.env.get("OPENAI_API_KEY");
    return k ? openai(k, Deno.env.get("OPENAI_MODEL") || "gpt-4o-mini") : null;
  }
  const k = Deno.env.get("GEMINI_API_KEY");
  return k ? gemini(k, Deno.env.get("GEMINI_MODEL") || "gemini-3.8-flash") : null;
}

/** Đọc JSON {reply, handoff, reason} AI trả về; AI trả chữ thường thì coi cả đoạn là câu trả lời. */
export function parseAnswer(raw: string): AiAnswer {
  const s = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  try {
    const j = JSON.parse(s);
    const reply = String(j.reply ?? "").trim();
    return { reply, handoff: j.handoff === true || !reply, reason: String(j.reason ?? "").slice(0, 200) };
  } catch {
    return { reply: s.slice(0, 1500), handoff: !s, reason: s ? "" : "AI trả nội dung rỗng" };
  }
}

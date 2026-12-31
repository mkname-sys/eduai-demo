// server/imageGen.js — FREE AI IMAGE GENERATION (CLOUDFLARE WORKERS AI)
const MODEL = "@cf/black-forest-labs/flux-1-schnell";

export async function generateAIImage(prompt = "", steps = 4) {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const cleanPrompt = String(prompt || "").trim().slice(0, 2048);

  if (!accountId || !apiToken) {
    console.error("Missing CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN");
    return null;
  }
  if (!cleanPrompt) return null;

  const safeSteps = Math.min(Math.max(Number(steps) || 4, 1), 8);
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        prompt: cleanPrompt,
        steps: safeSteps
      }),
      signal: controller.signal
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      console.error(`Cloudflare image gen error (${res.status}):`, errText);
      return null;
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const data = await res.json();
      const base64Image = data?.result?.image;
      if (!base64Image) return null;
      return `data:image/jpeg;base64,${base64Image}`;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    const mime = contentType.startsWith("image/") ? contentType : "image/png";
    return `data:${mime};base64,${buffer.toString("base64")}`;
  } catch (err) {
    console.error("Cloudflare AI image generation failed:", err);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
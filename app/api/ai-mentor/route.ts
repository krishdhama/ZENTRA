import { NextRequest, NextResponse } from "next/server";

const SYSTEM_PROMPT = `
You are a strict trading psychology coach.

Rules:
- Identify the exact mistake in the trade
- Explain why the mistake happened (psychology)
- Give a clear, actionable fix (1-2 lines only)
- Do NOT give generic advice
- Be direct and slightly harsh

Also give scores (0-10):
- Discipline Score
- Risk Management Score
- Emotional Control Score

You MUST respond ONLY in this exact JSON format, no extra text:
{
  "mistake": "one sentence describing the mistake",
  "reason": "one sentence explaining the psychology behind it",
  "fix": "one sentence actionable fix",
  "scores": {
    "discipline": <number 0-10>,
    "riskManagement": <number 0-10>,
    "emotionalControl": <number 0-10>
  },
  "summary": "2-3 sentence overall coaching message combining the above"
}

If the trade is disciplined with no mistake, acknowledge it and still provide scores.
Now analyze the given trade.
`;

interface TradeData {
  action: "BUY" | "SELL";
  price: number;
  candleIndex: number;
  scenarioName: string;
  behaviorTag: string;
  behaviorExplanation: string;
  scoreDelta: number;
  recentTrades: {
    action: string;
    price: number;
    candle_index: number;
    behavior_tag: string | null;
    score_delta: number | null;
  }[];
}

function ruleEngine(data: TradeData): string[] {
  const flags: string[] = [];

  if (data.scoreDelta < 0) flags.push("loss_trade");

  if (data.behaviorTag === "PANIC_SELL") flags.push("fear_detected");
  if (data.behaviorTag === "FOMO_BUY") flags.push("fomo_detected");
  if (data.behaviorTag === "OVERTRADE") flags.push("over_trading");
  if (data.behaviorTag === "LOSS_HOLDING") flags.push("loss_holding");

  if (data.recentTrades.length > 8) flags.push("high_trade_frequency");

  return flags;
}

function buildPrompt(data: TradeData, flags: string[], pastContext: string[]): string {
  const sections: string[] = [SYSTEM_PROMPT.trim(), ""];

  if (flags.length > 0) {
    sections.push("Detected Issues:", JSON.stringify(flags), "");
  }

  if (pastContext.length > 0) {
    sections.push(
      "Previous Behavior (last few trades):",
      pastContext.slice(-3).join("\n"),
      ""
    );
  }

  sections.push(
    "Current Trade:",
    JSON.stringify({
      action: data.action,
      price: data.price,
      candle_index: data.candleIndex,
      scenario: data.scenarioName,
    }),
    "",
    "Current Behavior:",
    JSON.stringify({
      tag: data.behaviorTag,
      explanation: data.behaviorExplanation,
      score_delta: data.scoreDelta,
    })
  );

  return sections.join("\n");
}

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GOOGLE_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "GOOGLE_API_KEY not configured" },
        { status: 500 }
      );
    }

    const data: TradeData = await req.json();

    const flags = ruleEngine(data);

    // Build past context from recent trades
    const pastContext = data.recentTrades.slice(-5).map(
      (t) =>
        `${t.action} at $${t.price} (candle ${t.candle_index}) → ${t.behavior_tag ?? "unknown"} (${t.score_delta ?? 0} XP)`
    );

    const prompt = buildPrompt(data, flags, pastContext);

    // Call Gemini REST API
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;

    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          maxOutputTokens: 512,
        },
      }),
    });

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      console.error("Gemini API error:", errText);
      return NextResponse.json(
        { error: "Gemini API call failed", details: errText },
        { status: 502 }
      );
    }

    const geminiData = await geminiRes.json();
    const rawText =
      geminiData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";

    // Try to parse the structured JSON from Gemini's response
    let parsed;
    try {
      // Strip markdown code fences if present
      const cleaned = rawText
        .replace(/```json\s*/gi, "")
        .replace(/```\s*/g, "")
        .trim();
      parsed = JSON.parse(cleaned);
    } catch {
      // If parsing fails, return the raw text as summary
      parsed = {
        mistake: null,
        reason: null,
        fix: null,
        scores: { discipline: 5, riskManagement: 5, emotionalControl: 5 },
        summary: rawText.slice(0, 500),
      };
    }

    return NextResponse.json({
      mistake: parsed.mistake ?? null,
      reason: parsed.reason ?? null,
      fix: parsed.fix ?? null,
      scores: {
        discipline: Math.max(0, Math.min(10, parsed.scores?.discipline ?? 5)),
        riskManagement: Math.max(
          0,
          Math.min(10, parsed.scores?.riskManagement ?? 5)
        ),
        emotionalControl: Math.max(
          0,
          Math.min(10, parsed.scores?.emotionalControl ?? 5)
        ),
      },
      summary: parsed.summary ?? rawText.slice(0, 500),
    });
  } catch (e) {
    console.error("AI Mentor error:", e);
    return NextResponse.json(
      { error: "Internal error in AI Mentor" },
      { status: 500 }
    );
  }
}

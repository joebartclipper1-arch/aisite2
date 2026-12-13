import OpenAI from 'openai';

export const runtime = 'nodejs';

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function POST(request: Request) {
  if (!process.env.OPENAI_API_KEY) {
    return Response.json(
      { error: 'OPENAI_API_KEY is not set in the project environment variables.' },
      { status: 500 },
    );
  }

  try {
    const body = await request.json();

    if (body.action === 'script') {
      const topic = String(body.topic || '').trim().slice(0, 500);
      const style = String(body.style || 'energetic').slice(0, 100);

      if (!topic) {
        return Response.json({ error: 'Enter a topic first.' }, { status: 400 });
      }

      const response = await client.responses.create({
        model: 'gpt-4.1-mini',
        input: `Create a YouTube Short plan about: ${topic}.
Style: ${style}.
Return ONLY valid JSON with these keys:
"title": a short engaging title,
"narration": natural spoken English for about one minute,
"scenes": exactly 6 objects, each with:
"caption": short on-screen text,
"imagePrompt": a detailed vertical 9:16 visual prompt with no text in the image.`,
      });

      const raw = response.output_text
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();

      const result = JSON.parse(raw);

      if (
        !result.title ||
        !result.narration ||
        !Array.isArray(result.scenes) ||
        result.scenes.length !== 6
      ) {
        throw new Error('The generated plan was incomplete. Try again.');
      }

      return Response.json(result);
    }

    if (body.action === 'voice') {
      const narration = String(body.narration || '').slice(0, 4000);

      if (!narration) {
        return Response.json({ error: 'Narration is empty.' }, { status: 400 });
      }

      const speech = await client.audio.speech.create({
        model: 'gpt-4o-mini-tts',
        voice: 'alloy',
        input: narration,
        response_format: 'mp3',
      });

      return new Response(await speech.arrayBuffer(), {
        headers: {
          'Content-Type': 'audio/mpeg',
          'Cache-Control': 'no-store',
        },
      });
    }

    if (body.action === 'image') {
      const prompt = String(body.prompt || '').slice(0, 1500);

      if (!prompt) {
        return Response.json({ error: 'Image prompt is empty.' }, { status: 400 });
      }

      const imageResponse = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'gpt-image-2.6-flare',
          prompt: `${prompt}. Portrait 9:16 composition, polished social video illustration.`,
          size: '1024x1536',
        }),
      });

      const imageResult = await imageResponse.json();

      if (!imageResponse.ok) {
        throw new Error(imageResult.error?.message || 'Image generation failed.');
      }

      const base64 = imageResult.data?.[0]?.b64_json;

      if (!base64) {
        throw new Error('OpenAI did not return an image.');
      }

      return Response.json({
        dataUrl: `data:image/png;base64,${base64}`,
      });
    }

    return Response.json({ error: 'Unknown action.' }, { status: 400 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'The request failed.';

    return Response.json({ error: message }, { status: 500 });
  }
}

'use client';

import { useRef, useState } from 'react';

type Scene = {
  caption: string;
  imagePrompt: string;
  image?: string;
};

type Plan = {
  title: string;
  narration: string;
  scenes: Scene[];
};

const box: React.CSSProperties = {
  width: '100%',
  padding: 12,
  borderRadius: 10,
  border: '1px solid #30384d',
  background: '#121a2d',
  color: 'white',
  boxSizing: 'border-box',
};

const button: React.CSSProperties = {
  padding: '12px 16px',
  border: 0,
  borderRadius: 10,
  background: '#7c5cff',
  color: 'white',
  fontWeight: 700,
  cursor: 'pointer',
};

export default function Home() {
  const [topic, setTopic] = useState('');
  const [style, setStyle] = useState('energetic');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [videoUrl, setVideoUrl] = useState('');

  const audioRef = useRef<HTMLAudioElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  async function call(body: unknown) {
    const response = await fetch('/api/short', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error.error || 'Request failed');
    }

    return response;
  }

  async function generate() {
    setBusy(true);
    setStatus('Writing your script…');
    setVideoUrl('');

    try {
      const response = await call({ action: 'script', topic, style });
      const newPlan: Plan = await response.json();

      setPlan(newPlan);
      setStatus('Creating narration…');

      const voiceResponse = await call({
        action: 'voice',
        narration: newPlan.narration,
      });

      if (audioUrl) URL.revokeObjectURL(audioUrl);

      setAudioUrl(URL.createObjectURL(await voiceResponse.blob()));
      setStatus('Script and voice are ready. Generate scene images, then export.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  async function makeImages() {
    if (!plan) return;

    setBusy(true);

    try {
      const updatedPlan = {
        ...plan,
        scenes: [...plan.scenes],
      };

      for (let i = 0; i < updatedPlan.scenes.length; i++) {
        setStatus(`Generating scene image ${i + 1} of 6…`);

        const response = await call({
          action: 'image',
          prompt: updatedPlan.scenes[i].imagePrompt,
        });

        const result = await response.json();

        updatedPlan.scenes[i] = {
          ...updatedPlan.scenes[i],
          image: result.dataUrl,
        };

        setPlan({
          ...updatedPlan,
          scenes: [...updatedPlan.scenes],
        });
      }

      setStatus('Images ready. Export your 60-second video.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Image generation failed.');
    } finally {
      setBusy(false);
    }
  }

  function draw(
    ctx: CanvasRenderingContext2D,
    scene: Scene,
    index: number,
    elapsed: number,
  ) {
    const canvas = ctx.canvas;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (scene.image) {
      const image = new Image();
      image.src = scene.image;

      try {
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      } catch {
        // Keep the background if the image has not loaded yet.
      }
    } else {
      const gradient = ctx.createLinearGradient(
        0,
        0,
        canvas.width,
        canvas.height,
      );
      gradient.addColorStop(0, '#19134a');
      gradient.addColorStop(1, '#d04a74');

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = 'rgba(0,0,0,.12)';
      ctx.beginPath();
      ctx.arc(800 - elapsed * 3, 520, 300, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = 'rgba(0,0,0,.5)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 42px Arial';
    ctx.fillText(plan?.title || '', canvas.width / 2, 130);

    ctx.font = 'bold 68px Arial';

    const words = scene.caption.split(' ');
    const lines: string[] = [];
    let line = '';

    for (const word of words) {
      const test = line ? `${line} ${word}` : word;

      if (ctx.measureText(test).width > 900) {
        lines.push(line);
        line = word;
      } else {
        line = test;
      }
    }

    if (line) lines.push(line);

    lines.forEach((text, lineIndex) => {
      ctx.fillText(text, canvas.width / 2, 900 + lineIndex * 86);
    });

    ctx.font = '32px Arial';
    ctx.fillText(
      `${String(index + 1).padStart(2, '0')} / 06`,
      canvas.width / 2,
      1770,
    );
  }

  async function exportVideo() {
    const canvas = canvasRef.current;
    const audio = audioRef.current;

    if (!plan || !canvas || !audio || !audioUrl) return;

    if (!('MediaRecorder' in window) || !canvas.captureStream) {
      setStatus('Video recording is not supported in this browser. Try desktop Chrome.');
      return;
    }

    setBusy(true);
    setStatus('Rendering 60-second video…');

    try {
      const context = canvas.getContext('2d');

      if (!context) {
        throw new Error('Could not prepare the video canvas.');
      }

      const videoStream = canvas.captureStream(30);
      const audioContext = new AudioContext();

      await audioContext.resume();

      const source = audioContext.createMediaElementSource(audio);
      const destination = audioContext.createMediaStreamDestination();

      source.connect(destination);
      source.connect(audioContext.destination);

      const stream = new MediaStream([
        ...videoStream.getVideoTracks(),
        ...destination.stream.getAudioTracks(),
      ]);

      const mimeType = MediaRecorder.isTypeSupported(
        'video/webm;codecs=vp9,opus',
      )
        ? 'video/webm;codecs=vp9,opus'
        : 'video/webm';

      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };

      const finished = new Promise<void>((resolve) => {
        recorder.onstop = () => resolve();
      });

      const start = performance.now();
      let animationFrame = 0;

      const render = () => {
        const seconds = Math.min(59.99, (performance.now() - start) / 1000);
        const sceneIndex = Math.min(5, Math.floor(seconds / 10));

        draw(context, plan.scenes[sceneIndex], sceneIndex, seconds);

        if (seconds < 60) {
          animationFrame = requestAnimationFrame(render);
        }
      };

      draw(context, plan.scenes[0], 0, 0);
      recorder.start();
      await audio.play();

      // Adjust narration speed to fit the one-minute timeline.
      audio.playbackRate = Math.max(0.75, Math.min(1.5, audio.duration / 60 || 1));

      render();

      await new Promise((resolve) => setTimeout(resolve, 60000));

      cancelAnimationFrame(animationFrame);
      recorder.stop();
      await finished;

      audio.pause();
      audio.currentTime = 0;
      source.disconnect();
      await audioContext.close();

      const blob = new Blob(chunks, { type: 'video/webm' });

      if (videoUrl) URL.revokeObjectURL(videoUrl);

      setVideoUrl(URL.createObjectURL(blob));
      setStatus('Export complete. Download your WebM video below.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Export failed. Try desktop Chrome.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ maxWidth: 760, margin: '0 auto', padding: '36px 20px' }}>
      <h1 style={{ fontSize: 36, marginBottom: 8 }}>ShortForge AI</h1>

      <p style={{ color: '#b8c0d4', lineHeight: 1.5 }}>
        Turn a topic into a narrated vertical short. OpenAI creates the script,
        voice, and scene artwork; your browser records the 60-second video.
      </p>

      <label htmlFor="topic">Video topic</label>
      <textarea
        id="topic"
        value={topic}
        onChange={(event) => setTopic(event.target.value)}
        placeholder="e.g. 5 surprising facts about deep-sea creatures"
        rows={3}
        style={{ ...box, display: 'block', margin: '8px 0 16px' }}
      />

      <label htmlFor="style">Style</label>
      <input
        id="style"
        value={style}
        onChange={(event) => setStyle(event.target.value)}
        style={{ ...box, display: 'block', margin: '8px 0 16px' }}
      />

      <button
        style={button}
        disabled={busy || !topic.trim()}
        onClick={generate}
      >
        {busy ? 'Working…' : 'Generate script + narration'}
      </button>

      {status && (
        <p role="status" style={{ color: '#c9c2ff' }}>
          {status}
        </p>
      )}

      {plan && (
        <section style={{ marginTop: 24 }}>
          <h2>{plan.title}</h2>
          <p style={{ lineHeight: 1.6 }}>{plan.narration}</p>

          <button style={button} disabled={busy} onClick={makeImages}>
            Generate 6 scene images
          </button>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 12,
              margin: '18px 0',
            }}
          >
            {plan.scenes.map((scene, index) => (
              <div
                key={index}
                style={{
                  background: '#121a2d',
                  padding: 12,
                  borderRadius: 10,
                }}
              >
                <b>Scene {index + 1}</b>
                <p>{scene.caption}</p>

                {scene.image && (
                  <img
                    src={scene.image}
                    alt={scene.caption}
                    style={{ width: '100%', borderRadius: 8 }}
                  />
                )}
              </div>
            ))}
          </div>

          {audioUrl && (
            <>
              <audio
                ref={audioRef}
                src={audioUrl}
                controls
                style={{ width: '100%', marginBottom: 12 }}
              />
              <br />
              <button style={button} disabled={busy} onClick={exportVideo}>
                Export 60-second video
              </button>
            </>
          )}

          {videoUrl && (
            <p>
              <a
                href={videoUrl}
                download="youtube-short.webm"
                style={{ color: '#c9c2ff' }}
              >
                Download youtube-short.webm
              </a>
            </p>
          )}
        </section>
      )}

      <canvas
        ref={canvasRef}
        width={1080}
        height={1920}
        style={{ display: 'none' }}
      />
    </main>
  );
}

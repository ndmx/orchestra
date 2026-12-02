import fs from 'node:fs';
import { parseEnv } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const variant = process.argv[3] || 'question';
if (!['question', 'reply', 'listening', 'greeting-listen', 'offscreen-listen', 'instrumental-listen', 'agreement', 'curiosity', 'thinking', 'encouragement', 'disagreement', 'amusement'].includes(variant)) throw new Error('Unknown variant');
const dir = path.join(root, 'apps/portrait-lab/output', variant === 'question' ? 'veo-aya-v2' : `veo-aya-v2-${variant}`);
fs.mkdirSync(dir, { recursive: true });
const statePath = path.join(dir, 'operation.json');
const env = parseEnv(fs.readFileSync(path.join(root, 'orchestra_ai/.env'), 'utf8'));
const key = env.GOOGLE_API_KEY || env.GEMINI_API_KEY;
if (!key) throw new Error('Google API key missing');
const base = 'https://generativelanguage.googleapis.com/v1beta';
const model = 'veo-3.1-fast-generate-preview';
const prompt = 'Animate this fictional adult woman, age 27, preserving her face, cream blazer, jewelry, hair, and gray background. Locked camera, frontal eye-level portrait, natural realistic video conversation. She looks at the camera, then asks clearly in a warm natural adult female voice: "What do you think?" Her mouth movements match those exact words. A subtle curious eyebrow lift as she asks, followed by a small relaxed smile. Finish speaking by 3 seconds, then listen quietly. Gentle natural breathing, minimal head movement. Single continuous shot. No other words, no music, no captions, no cuts, no zoom.';
const parameters = { durationSeconds: ['offscreen-listen','instrumental-listen'].includes(variant) ? 8 : variant === 'greeting-listen' ? 6 : 4, resolution: '720p', aspectRatio: '9:16', personGeneration: 'allow_adult', sampleCount: 1 };
const reactions = {
  encouragement: ['That sounds great. Go on.', 'An encouraging small nod, warm smile and slight forward lean, as if inviting a friend to continue.'],
  disagreement: ['I see it a little differently.', 'A gentle small head shake with a calm thoughtful expression, relaxed eyebrows, friendly respectful disagreement, not anger.'],
  amusement: ['Well, that was unexpected!', 'A spontaneous amused smile, briefly raised eyebrows and a small natural shoulder lift, playful surprise without exaggerated acting.'],
  agreement: ['Yes, exactly.', 'A small affirmative nod and a warm smile, sincere agreement.'],
  curiosity: ['Oh, really?', 'A subtle surprised eyebrow lift and slight head tilt, interested rather than exaggerated.'],
  thinking: ['Let me think.', 'A thoughtful brief upward glance then return her gaze toward the camera, relaxed brows.']
};
const reaction = reactions[variant];
const selectedPrompt = variant === 'instrumental-listen' ? 'Animate the provided portrait as a calm attentive silent listener. One uninterrupted eight-second fixed-camera shot. Preserve this fictional adult womans face, hair, cream blazer, black top, jewelry and gray background precisely. Her lips are gently sealed together for the ENTIRE eight seconds. The shape of her closed lips remains unchanged. Her jaw is motionless. No speech or words anywhere in this scene. No smiles with teeth. Very restrained motion: gentle breathing, two natural blinks, one barely perceptible nod and direct warm eye contact. Start and finish upright facing the camera in the identical pose. Soundtrack: soft instrumental solo piano playing a gentle continuous melody, without vocals. Absolutely no talking, singing, mouthing, lip movement, captions or subtitles. No camera move, zoom, edit, cut or transition. A living portrait at rest, not a speaking performance.' : variant === 'offscreen-listen' ? 'A single continuous eight-second locked-camera portrait shot of this fictional adult woman. Preserve the reference identity, cream blazer, black top, jewelry, hair, background, framing and lighting exactly. This is a reaction shot: she LISTENS to a different person who is outside the frame, behind the camera. The offscreen adult MALE voice says: I was thinking we could take a walk by the river tomorrow, and then find somewhere nice for lunch. The visible woman says absolutely nothing. Her lips remain gently CLOSED and her jaw remains at rest for the entire shot; no teeth, no lip syncing, no mouthing, no vocal response. Her gaze stays near the camera. At about two seconds she blinks naturally, at four seconds gives one tiny slow acknowledging nod, at six seconds blinks again. Subtle natural breathing. Restrained attentive neutral expression, no broad smile. Finish in the same relaxed frontal pose as the start. No captions, subtitles, text, cuts, camera movement or music. Only the offscreen male voice is audible.' : reaction ? prompt.replace('What do you think?', reaction[0]).replace('then asks clearly', 'then speaks clearly').replace('A subtle curious eyebrow lift as she asks, followed by a small relaxed smile.', reaction[1]) : variant === 'greeting-listen' ? 'Animate this fictional adult woman, preserving her face, cream blazer, jewelry, hair, and gray background. Locked frontal eye-level camera. A realistic six-second video call. In the first second only she says clearly and warmly: Hi. Then for all remaining five seconds she listens attentively with her lips gently closed, no further speech, no mouthing words, no teeth visible. A calm neutral friendly expression, subtle breathing and one natural blink. Her jaw rests still after the greeting. Keep the head nearly still and gaze toward the camera. Audio: the single greeting followed by quiet indoor room ambience. No music, no captions, no cuts, no camera movement.' : variant === 'question' ? prompt : variant === 'reply'
  ? prompt.replace('What do you think?', 'Tell me a little more.').replace('then asks clearly', 'then says clearly').replace('A subtle curious eyebrow lift as she asks', 'A subtle encouraging eyebrow lift as she speaks')
  : 'Animate this fictional adult woman, age 27, preserving her face, cream blazer, jewelry, hair, and gray background. Locked camera, frontal eye-level portrait, natural realistic video conversation. She is quietly listening to someone behind the camera. Lips relaxed and closed throughout. One natural blink and a tiny acknowledging nod, very subtle friendly expression. Gentle natural breathing, minimal head movement. Start and finish in a relaxed neutral frontal pose. Audio: quiet indoor room tone with a soft steady ventilation hum. She does not speak. No music, no captions, no cuts, no zoom.';
const redact = value => JSON.stringify(value).split(key).join('[REDACTED]');
async function request(url, options = {}) {
  const r = await fetch(url, { ...options, headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json', ...options.headers }, signal: AbortSignal.timeout(120000) });
  const data = await r.json();
  if (!r.ok) throw new Error(`Google HTTP ${r.status}: ${redact(data)}`);
  return data;
}
if (process.argv[2] === 'submit') {
  if (fs.existsSync(statePath)) throw new Error('Existing attempt found; use status. No automatic resubmission.');
  fs.writeFileSync(path.join(dir, 'request.json'), JSON.stringify({ model, prompt: selectedPrompt, parameters, source: 'apps/avatar-lab/public/assets/aya-source-v2.png', estimatedUSD: parameters.durationSeconds * 0.10 }, null, 2));
  fs.writeFileSync(statePath, JSON.stringify({ status: 'submitting', startedAt: new Date().toISOString() }));
  const image = { mimeType: 'image/png', bytesBase64Encoded: fs.readFileSync(path.join(root, 'apps/avatar-lab/public/assets/aya-source-v2.png')).toString('base64') };
  try {
    const operation = await request(`${base}/models/${model}:predictLongRunning`, { method: 'POST', body: JSON.stringify({ instances: [{ prompt: selectedPrompt, image }], parameters }) });
    fs.writeFileSync(statePath, redact(operation));
    console.log(redact(operation));
  } catch (error) {
    fs.writeFileSync(path.join(dir, 'error.txt'), String(error));
    throw error;
  }
} else if (process.argv[2] === 'status') {
  const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  if (!saved.name) throw new Error('No operation name; inspect prior error before any new attempt.');
  const operation = await request(`${base}/${saved.name}`);
  fs.writeFileSync(statePath, redact(operation));
  const uri = operation.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri;
  if (uri) {
    const url = new URL(uri);
    if (url.protocol !== 'https:' || url.hostname !== 'generativelanguage.googleapis.com') throw new Error('Unexpected download host');
    const response = await fetch(url, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(120000) });
    if (!response.ok) throw new Error(`Download HTTP ${response.status}`);
    const destination = path.join(dir, `aya-${variant}.mp4`);
    fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
    console.log(`Saved ${destination}`);
  } else console.log(redact(operation));
} else throw new Error('Use submit or status');

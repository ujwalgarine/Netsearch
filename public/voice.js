// Voice practice: a spoken coffee chat with the persona (ElevenLabs agent over a WebSocket).
// Voice sessions open in their own view (#pr-vchat) with a floating orb that reacts to whoever
// is talking. The persona says one thing, then listens; start talking (or press Cut in) to
// interrupt it. Ending the call imports the official transcript on the server, then the normal
// report (with its transcript) is written by endPractice() in practice.js.
// Uses $, el, icon, toast, request, APP_NAME from app.js and pr, two, personaInitial,
// renderSheet, goalLine, endPractice from practice.js.

const vc = {
  enabled: false,
  call: null, // the live call, see startCall()
  raf: 0,
};
pr.panels.voice = $('pr-vchat'); // showPanel() hides/shows every panel in pr.panels

const orb = $('vc-orb');
const statusEl = $('vc-status');
const captions = $('vc-captions');
const startBtn = $('vc-start');
const cutBtn = $('vc-cut');
const endBtn = $('vc-end');

fetch('/api/status')
  .then((r) => r.json())
  .then((s) => {
    vc.enabled = Boolean(s.voice);
    $('pr-mode-step').hidden = !vc.enabled; // the Text / Voice choice in setup
  })
  .catch(() => {});

// The "Their voice" choice only matters for voice practice.
$('pr-form').addEventListener('change', () => {
  $('pr-voice-gender').hidden = new FormData($('pr-form')).get('mode') !== 'voice';
});

// ---------------------------------------------------------------------------
// View
// ---------------------------------------------------------------------------

function renderVoice(s) {
  showPanel('voice');
  pr.view.classList.add('is-chat'); // full-height layout, like the text chat
  document.title = `Voice practice with ${s.persona.first_name} · ${APP_NAME}`;
  $('vc-avatar').textContent = personaInitial(s.persona);
  $('vc-persona').replaceChildren(el('strong', null, s.persona.first_name), document.createTextNode(` · ${s.persona.label}`));
  document.querySelector('.vc-tip').textContent = `Tip: headphones stop ${s.persona.first_name} from hearing itself. Start talking any time to cut in.`;
  renderSheet($('vc-side-body'), { ...s.connection, talking_points: s.talking_points }, goalLine(s));
  captions.replaceChildren();
  $('vc-timer').textContent = '--:--';
  setState('idle', s.turns_used ? 'Pick up where you left off.' : `${s.persona.first_name} is ready when you are.`);
}

function setState(state, text) {
  orb.dataset.state = state;
  if (text !== undefined) statusEl.textContent = text;
  const live = !['idle', 'saving'].includes(state);
  startBtn.hidden = live || state === 'saving';
  cutBtn.hidden = state !== 'speaking';
  endBtn.disabled = state === 'saving' || state === 'connecting';
}

// Live captions: the last few lines of the call.
function caption(role, text) {
  const line = el('p', `vc-line ${role === 'user' ? 'you' : 'them'}`);
  line.append(el('span', 'label', role === 'user' ? 'You' : pr.session.persona.first_name), document.createTextNode(text));
  captions.append(line);
  while (captions.children.length > 4) captions.firstChild.remove();
}

// The orb follows the loudness of whoever is talking (agent output or your mic).
function animateOrb() {
  const call = vc.call;
  if (!call) return;
  const an = orb.dataset.state === 'speaking' ? call.outAnalyser : call.micAnalyser;
  an.getFloatTimeDomainData(call.levels);
  let sum = 0;
  for (const v of call.levels) sum += v * v;
  const rms = Math.sqrt(sum / call.levels.length);
  call.level += (Math.min(1, rms * 6) - call.level) * 0.25; // smooth it
  orb.style.setProperty('--level', call.level.toFixed(3));
  vc.raf = requestAnimationFrame(animateOrb);
}

function startTimer(call, seconds) {
  const endAt = Date.now() + seconds * 1000;
  const tick = () => {
    const left = Math.max(0, Math.round((endAt - Date.now()) / 1000));
    $('vc-timer').textContent = `${two(Math.floor(left / 60))}:${two(left % 60)}`;
  };
  tick();
  call.timer = setInterval(tick, 1000);
}

// ---------------------------------------------------------------------------
// Audio helpers (16 kHz 16-bit PCM both ways)
// ---------------------------------------------------------------------------

const b64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
function bytesToB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function playChunk(call, b64) {
  const bytes = b64ToBytes(b64);
  const pcm = new Int16Array(bytes.buffer, 0, bytes.byteLength >> 1);
  const buf = call.ctx.createBuffer(1, pcm.length, 16000);
  const data = buf.getChannelData(0);
  for (let i = 0; i < pcm.length; i++) data[i] = pcm[i] / 0x8000;
  const src = call.ctx.createBufferSource();
  src.buffer = buf;
  src.connect(call.outAnalyser);
  const at = Math.max(call.ctx.currentTime, call.nextTime);
  src.start(at);
  call.nextTime = at + buf.duration;
  call.playing.add(src);
  src.onended = () => {
    call.playing.delete(src);
    // Finished its turn: back to listening.
    if (!call.playing.size && vc.call === call && orb.dataset.state === 'speaking') setState('listening', 'Your turn. Go ahead.');
  };
  if (orb.dataset.state !== 'speaking') setState('speaking', `${pr.session.persona.first_name} is talking…`);
}

function stopPlayback(call) {
  for (const src of call.playing) try { src.stop(); } catch {}
  call.playing.clear();
  call.nextTime = 0;
}

// ---------------------------------------------------------------------------
// The call
// ---------------------------------------------------------------------------

async function startCall() {
  const s = pr.session;
  if (!s || vc.call || s.ending) return;
  setState('connecting', 'Connecting… allow the microphone if your browser asks.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  } catch {
    setState('idle', 'Microphone access was blocked. Allow it in your browser, then try again.');
    return;
  }
  let start;
  try {
    start = await request('POST', `/api/practice/${s.id}/voice`, {});
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    setState('idle', err.message);
    return;
  }

  const ctx = new AudioContext({ sampleRate: 16000 });
  await ctx.audioWorklet.addModule('/voice-worklet.js');
  const mic = ctx.createMediaStreamSource(stream);
  const capture = new AudioWorkletNode(ctx, 'pcm-capture');
  const micAnalyser = ctx.createAnalyser();
  const outAnalyser = ctx.createAnalyser();
  micAnalyser.fftSize = outAnalyser.fftSize = 512;
  mic.connect(capture);
  mic.connect(micAnalyser);
  outAnalyser.connect(ctx.destination);

  const ws = new WebSocket(start.signed_url);
  const call = (vc.call = {
    ws, ctx, stream, capture, micAnalyser, outAnalyser,
    levels: new Float32Array(512), level: 0,
    sessionId: s.id, conversationId: null, ready: false,
    playing: new Set(), nextTime: 0, muted: false, timer: 0,
  });

  ws.onopen = () => {
    ws.send(JSON.stringify({
      type: 'conversation_initiation_client_data',
      dynamic_variables: start.dynamic_variables,
      conversation_config_override: {
        conversation: { max_duration_seconds: start.max_duration_seconds },
        tts: { ...(start.voice_id ? { voice_id: start.voice_id } : {}), ...(start.speech ?? {}) }, // voice + tone's pace
      },
    }));
  };
  capture.port.onmessage = (e) => {
    if (call.ready && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ user_audio_chunk: bytesToB64(e.data) }));
  };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    switch (msg.type) {
      case 'conversation_initiation_metadata':
        call.conversationId = msg.conversation_initiation_metadata_event?.conversation_id ?? null;
        call.ready = true;
        startTimer(call, start.max_duration_seconds);
        setState('listening', `Connected. ${pr.session.persona.first_name} will say hi…`);
        break;
      case 'audio':
        // After "Cut in", drop the rest of that reply until you've spoken.
        if (!call.muted && msg.audio_event?.audio_base_64) playChunk(call, msg.audio_event.audio_base_64);
        break;
      case 'interruption': // you started talking over the agent
        stopPlayback(call);
        setState('listening', 'Listening…');
        break;
      case 'agent_response':
        if (msg.agent_response_event?.agent_response) caption('assistant', msg.agent_response_event.agent_response);
        break;
      case 'user_transcript':
        call.muted = false;
        if (msg.user_transcription_event?.user_transcript) caption('user', msg.user_transcription_event.user_transcript);
        setState('thinking', `${pr.session.persona.first_name} is thinking…`);
        break;
      case 'ping':
        ws.send(JSON.stringify({ type: 'pong', event_id: msg.ping_event?.event_id }));
        break;
    }
  };
  ws.onclose = () => { if (vc.call === call) hangUp(); };
  ws.onerror = () => { if (vc.call === call) statusEl.textContent = 'The voice connection dropped.'; };
  animateOrb();
}

// Stop the agent mid-sentence and hand the floor to you.
function cutIn() {
  const call = vc.call;
  if (!call) return;
  call.muted = true;
  stopPlayback(call);
  setState('listening', 'Go ahead, you have the floor.');
}

// Close the call and import its transcript. Returns once the transcript is saved.
async function hangUp() {
  const call = vc.call;
  if (!call) return;
  vc.call = null;
  cancelAnimationFrame(vc.raf);
  clearInterval(call.timer);
  try { call.ws.close(); } catch {}
  stopPlayback(call);
  call.stream.getTracks().forEach((t) => t.stop());
  call.ctx.close().catch(() => {});
  orb.style.setProperty('--level', 0);
  if (!call.conversationId) return setState('idle', 'Call ended.');
  setState('saving', 'Saving the transcript…');
  try {
    await request('POST', `/api/practice/${call.sessionId}/voice/finish`, { conversation_id: call.conversationId });
    const full = await request('GET', `/api/practice/${call.sessionId}`);
    if (pr.session?.id === call.sessionId && !pr.session.ending) pr.session = full;
    setState('idle', 'Call saved. Start it again, or end to get your feedback.');
  } catch (err) {
    setState('idle', `Couldn't save the transcript: ${err.message}`);
  }
}

startBtn.addEventListener('click', startCall);
cutBtn.addEventListener('click', cutIn);
endBtn.addEventListener('click', () => endPractice()); // endPractice → voiceBeforeEnd → hangUp

// Called by endPractice() so a live call is saved before the report is written.
async function voiceBeforeEnd() {
  if (vc.call) await hangUp();
}

// Leaving the voice view (any route change hides its panel) ends the call.
new MutationObserver(() => { if (vc.call && pr.panels.voice.hidden) hangUp(); })
  .observe(pr.panels.voice, { attributes: true, attributeFilter: ['hidden'] });

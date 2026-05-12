const video = document.getElementById("video");
const canvas = document.getElementById("motionCanvas");
const ctx = canvas.getContext("2d", { willReadFrequently: true });
const cameraToggle = document.getElementById("cameraToggle");
const cameraStatus = document.getElementById("cameraStatus");
const motionScore = document.getElementById("motionScore");
const intentTitle = document.getElementById("intentTitle");
const intentText = document.getElementById("intentText");
const gestureList = document.getElementById("gestureList");
const phraseGrid = document.getElementById("phraseGrid");
const transcript = document.getElementById("transcript");
const clearTranscript = document.getElementById("clearTranscript");
const speakIntent = document.getElementById("speakIntent");
const pinIntent = document.getElementById("pinIntent");

const gestures = [
  {
    id: "left",
    key: "L",
    name: "Left gesture",
    hint: "Need help",
    phrase: "I need help.",
    response: "I need help. Please come closer or contact someone nearby."
  },
  {
    id: "center",
    key: "C",
    name: "Center gesture",
    hint: "Yes or confirm",
    phrase: "Yes, that is correct.",
    response: "Yes. I understand and confirm."
  },
  {
    id: "right",
    key: "R",
    name: "Right gesture",
    hint: "No or stop",
    phrase: "No. Please stop.",
    response: "No. Please stop or choose another option."
  },
  {
    id: "sweep",
    key: "S",
    name: "Wide sweep",
    hint: "Urgent attention",
    phrase: "This is urgent.",
    response: "This is urgent. I need immediate attention."
  }
];

const phrases = [
  "I am deaf.",
  "I cannot speak.",
  "Please write it down.",
  "Call my contact.",
  "I need a doctor.",
  "I am in pain.",
  "Thank you.",
  "Give me a moment."
];

let stream = null;
let previousFrame = null;
let rafId = null;
let lastIntent = null;
let lastEmit = 0;

function renderGestures(activeId) {
  gestureList.innerHTML = gestures
    .map(
      (gesture) => `
        <button class="gesture-card ${gesture.id === activeId ? "active" : ""}" type="button" data-gesture="${gesture.id}">
          <span class="gesture-icon">${gesture.key}</span>
          <span>
            <strong>${gesture.name}</strong>
            <small>${gesture.hint}</small>
          </span>
        </button>
      `
    )
    .join("");
}

function renderPhrases() {
  phraseGrid.innerHTML = phrases
    .map((phrase) => {
      const emergency = /doctor|pain|contact/i.test(phrase) ? " emergency" : "";
      return `<button class="${emergency}" type="button" data-phrase="${phrase}">${phrase}</button>`;
    })
    .join("");
}

function setIntent(title, text, source = "Gesture") {
  lastIntent = { title, text };
  intentTitle.textContent = title;
  intentText.textContent = text;
  addTranscript(`${source}: ${text}`);
}

function addTranscript(text) {
  const item = document.createElement("li");
  item.textContent = text;
  transcript.prepend(item);
  while (transcript.children.length > 8) {
    transcript.lastElementChild.remove();
  }
}

async function toggleCamera() {
  if (stream) {
    stopCamera();
    return;
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: 960, height: 720 },
      audio: false
    });
    video.srcObject = stream;
    cameraToggle.textContent = "Stop camera";
    cameraStatus.textContent = "Camera active";
    previousFrame = null;
    detectMotion();
  } catch (error) {
    cameraStatus.textContent = "Camera blocked";
    setIntent("Camera unavailable", "Use the phrase board or allow camera access.", "System");
  }
}

function stopCamera() {
  stream.getTracks().forEach((track) => track.stop());
  stream = null;
  previousFrame = null;
  cancelAnimationFrame(rafId);
  cameraToggle.textContent = "Start camera";
  cameraStatus.textContent = "Camera idle";
  motionScore.textContent = "0%";
  renderGestures();
  document.querySelectorAll(".zone").forEach((zone) => zone.classList.remove("active"));
}

function detectMotion() {
  if (!stream) return;

  if (video.readyState >= 2) {
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);

    if (previousFrame) {
      const result = analyzeFrame(frame.data, previousFrame.data, canvas.width, canvas.height);
      motionScore.textContent = `${Math.min(99, Math.round(result.total * 100))}%`;
      updateZones(result.zone);

      if (result.gesture && Date.now() - lastEmit > 1400) {
        const gesture = gestures.find((item) => item.id === result.gesture);
        renderGestures(gesture.id);
        setIntent(gesture.phrase, gesture.response);
        lastEmit = Date.now();
      }
    }

    previousFrame = frame;
  }

  rafId = requestAnimationFrame(detectMotion);
}

function analyzeFrame(current, previous, width, height) {
  const zones = { left: 0, center: 0, right: 0 };
  let changed = 0;
  let samples = 0;

  for (let y = 0; y < height; y += 6) {
    for (let x = 0; x < width; x += 6) {
      const i = (y * width + x) * 4;
      const diff =
        Math.abs(current[i] - previous[i]) +
        Math.abs(current[i + 1] - previous[i + 1]) +
        Math.abs(current[i + 2] - previous[i + 2]);

      if (diff > 64) {
        changed += 1;
        if (x < width / 3) zones.left += 1;
        else if (x < (width * 2) / 3) zones.center += 1;
        else zones.right += 1;
      }
      samples += 1;
    }
  }

  const total = changed / samples;
  const entries = Object.entries(zones).sort((a, b) => b[1] - a[1]);
  const zone = entries[0][1] > 12 ? entries[0][0] : null;
  const spread = Object.values(zones).filter((value) => value > 10).length;
  let gesture = null;

  if (total > 0.085 && spread >= 2) gesture = "sweep";
  else if (total > 0.035 && zone) gesture = zone;

  return { total, zone, gesture };
}

function updateZones(activeZone) {
  document.querySelectorAll(".zone").forEach((zone) => {
    zone.classList.toggle("active", zone.dataset.zone === activeZone);
  });
}

function speak(text) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.92;
  utterance.pitch = 1;
  window.speechSynthesis.speak(utterance);
}

cameraToggle.addEventListener("click", toggleCamera);

gestureList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-gesture]");
  if (!button) return;
  const gesture = gestures.find((item) => item.id === button.dataset.gesture);
  renderGestures(gesture.id);
  setIntent(gesture.phrase, gesture.response, "Manual gesture");
});

phraseGrid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-phrase]");
  if (!button) return;
  setIntent(button.dataset.phrase, button.dataset.phrase, "Phrase");
});

speakIntent.addEventListener("click", () => {
  if (lastIntent) speak(lastIntent.text);
});

pinIntent.addEventListener("click", () => {
  if (lastIntent) addTranscript(`Pinned: ${lastIntent.text}`);
});

clearTranscript.addEventListener("click", () => {
  transcript.innerHTML = "";
});

renderGestures();
renderPhrases();

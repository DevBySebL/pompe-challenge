
const STORAGE_KEY = "pompeChallengeData";
const DAILY_GOAL = 10;

let workoutCount = 0;
let cameraStream = null;
let poseLandmarker = null;
let animationId = null;
let cameraRunning = false;
let armPhase = null;
let angleHistory = [];

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch (error) {
    console.error("Erreur de lecture", error);
  }

  return { sessions: [], totalXP: 0, lastWorkout: null };
}

let data = loadData();

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function getToday() {
  return new Date().toLocaleDateString("fr-CA");
}

function getTotalPushups() {
  return data.sessions.reduce((sum, s) => sum + s.count, 0);
}

function getTodayPushups() {
  return data.sessions
    .filter(s => s.date === getToday())
    .reduce((sum, s) => sum + s.count, 0);
}

function getBestSet() {
  return data.sessions.reduce(
    (best, s) => Math.max(best, s.count), 0
  );
}

function getLevel() {
  return Math.floor(data.totalXP / 100) + 1;
}

function getLevelName(level) {
  if (level >= 20) return "Légende";
  if (level >= 15) return "Champion";
  if (level >= 10) return "Expert";
  if (level >= 5) return "Confirmé";
  if (level >= 3) return "Intermédiaire";
  return "Débutant";
}

function getStreak() {
  const dates = [...new Set(
    data.sessions.map(s => s.date)
  )].sort().reverse();

  if (!dates.length) return 0;

  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  const todayString = today.toLocaleDateString("fr-CA");
  const yesterdayString = yesterday.toLocaleDateString("fr-CA");

  if (dates[0] !== todayString && dates[0] !== yesterdayString) {
    return 0;
  }

  let streak = 0;
  let expected = new Date(dates[0] + "T12:00:00");

  for (const date of dates) {
    if (date !== expected.toLocaleDateString("fr-CA")) break;
    streak++;
    expected.setDate(expected.getDate() - 1);
  }

  return streak;
}

function updateDashboard() {
  const total = getTotalPushups();
  const today = getTodayPushups();
  const level = getLevel();

  document.getElementById("totalPushups").textContent = total;
  document.getElementById("bestSet").textContent = getBestSet();
  document.getElementById("totalXP").textContent = data.totalXP;
  document.getElementById("streak").textContent = getStreak();

  document.getElementById("dailyProgress").textContent =
    Math.min(today, DAILY_GOAL);

  document.getElementById("dailyGoal").textContent = DAILY_GOAL;

  document.getElementById("dailyBar").style.width =
    Math.min(today / DAILY_GOAL * 100, 100) + "%";

  document.getElementById("challengeMessage").textContent =
    today >= DAILY_GOAL
      ? "🏆 Défi quotidien réussi ! Bravo !"
      : "Encore " + (DAILY_GOAL - today) + " pompes pour réussir !";

  document.getElementById("levelBadge").textContent = "NIVEAU " + level;
  document.getElementById("levelName").textContent = getLevelName(level);

  const xp = data.totalXP % 100;

  document.getElementById("xpProgress").textContent = xp + " / 100 XP";
  document.getElementById("xpBar").style.width = xp + "%";

  document.getElementById("historyTotal").textContent = total;
  document.getElementById("historySessions").textContent =
    data.sessions.length;

  document.getElementById("profileLevel").textContent =
    "Niveau " + level + " – " + getLevelName(level);

  document.getElementById("challengeDate").textContent =
    new Date().toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long"
    });

  updateHistory();
}

function showPage(pageId, button) {
  document.querySelectorAll(".page").forEach(page => {
    page.classList.remove("active");
  });

  document.getElementById(pageId).classList.add("active");

  document.querySelectorAll(".nav-item").forEach(item => {
    item.classList.remove("active");
  });

  if (button) button.classList.add("active");
}

function startWorkout() {
  stopCamera();
  workoutCount = 0;
  armPhase = null;
  angleHistory = [];

  document.getElementById("liveCounter").textContent = "0";

  showPage("workoutPage", document.querySelectorAll(".nav-item")[1]);

  document.getElementById("cameraStatus").textContent =
    "Prêt ! Active la caméra pour commencer.";
}

function addPushup() {
  workoutCount++;
  document.getElementById("liveCounter").textContent = workoutCount;
}

function calculateAngle(a, b, c) {
  const radians =
    Math.atan2(c.y - b.y, c.x - b.x) -
    Math.atan2(a.y - b.y, a.x - b.x);

  let degrees = Math.abs(radians * 180 / Math.PI);

  if (degrees > 180) degrees = 360 - degrees;

  return degrees;
}

function detectPushup(landmarks) {
  // Points MediaPipe : épaules, coudes et poignets.
  const sides = [
    { shoulder: 11, elbow: 13, wrist: 15 },
    { shoulder: 12, elbow: 14, wrist: 16 }
  ];

  let bestSide = null;
  let bestVisibility = 0;

  for (const side of sides) {
    const a = landmarks[side.shoulder];
    const b = landmarks[side.elbow];
    const c = landmarks[side.wrist];

    const visibility = Math.min(
      a.visibility ?? 1,
      b.visibility ?? 1,
      c.visibility ?? 1
    );

    if (visibility > bestVisibility) {
      bestVisibility = visibility;
      bestSide = { a, b, c };
    }
  }

  if (!bestSide || bestVisibility < 0.55) {
    return;
  }

  const angle = calculateAngle(
    bestSide.a,
    bestSide.b,
    bestSide.c
  );

  angleHistory.push(angle);

  if (angleHistory.length > 5) {
    angleHistory.shift();
  }

  const averageAngle =
    angleHistory.reduce((sum, value) => sum + value, 0) /
    angleHistory.length;

  const status = document.getElementById("cameraStatus");

  if (armPhase === null) {
    armPhase = averageAngle > 150 ? "up" : "down";
    status.textContent =
      "Bras détecté ! Effectue une pompe complète.";
    return;
  }

  if (averageAngle < 95 && armPhase === "up") {
    armPhase = "down";
    status.textContent = "Descente détectée ! Remonte.";
  }

  if (averageAngle > 155 && armPhase === "down") {
    armPhase = "up";
    workoutCount++;

    document.getElementById("liveCounter").textContent =
      workoutCount;

    status.textContent = "💪 Pompe validée ! Continue !";
  }
}

async function startCamera() {
  const status = document.getElementById("cameraStatus");
  const placeholder = document.getElementById("cameraPlaceholder");

  if (!navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia) {
    status.textContent =
      "Caméra indisponible. Vérifie que le site utilise HTTPS.";
    return;
  }

  try {
    status.textContent = "Activation de la caméra...";

    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: "user",
        width: { ideal: 640 },
        height: { ideal: 480 }
      }
    });

    placeholder.innerHTML = "";

    const video = document.createElement("video");
    video.id = "workoutVideo";
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.srcObject = cameraStream;
    video.style.width = "100%";
    video.style.maxHeight = "300px";
    video.style.objectFit = "contain";
    video.style.borderRadius = "12px";

    placeholder.appendChild(video);

    await video.play();

    status.textContent = "Chargement de la reconnaissance corporelle...";

    const visionModule = await import(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs"
    );

    const { FilesetResolver, PoseLandmarker } = visionModule;

    const vision = await FilesetResolver.forVisionTasks(
      "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
    );

    const modelOptions = {
      baseOptions: {
        modelAssetPath:
          "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
        delegate: "GPU"
      },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.55,
      minPosePresenceConfidence: 0.55,
      minTrackingConfidence: 0.55
    };

    try {
      poseLandmarker = await PoseLandmarker.createFromOptions(
        vision,
        modelOptions
      );
    } catch (gpuError) {
      console.warn("GPU indisponible, essai CPU", gpuError);

      modelOptions.baseOptions.delegate = "CPU";

      poseLandmarker = await PoseLandmarker.createFromOptions(
        vision,
        modelOptions
      );
    }

    cameraRunning = true;
    status.textContent =
      "Reconnaissance active ! Place-toi de profil devant la caméra.";

    let lastVideoTime = -1;

    function processFrame() {
      if (!cameraRunning || !video.isConnected) return;

      if (video.readyState >= 2 &&
          video.currentTime !== lastVideoTime) {

        lastVideoTime = video.currentTime;

        try {
          const result = poseLandmarker.detectForVideo(
            video,
            performance.now()
          );

          if (result.landmarks && result.landmarks.length > 0) {
            detectPushup(result.landmarks[0]);
          } else {
            status.textContent =
              "Corps non détecté. Éloigne-toi légèrement de la caméra.";
          }
        } catch (error) {
          console.error("Erreur de détection", error);
        }
      }

      animationId = requestAnimationFrame(processFrame);
    }

    processFrame();

  } catch (error) {
    console.error(error);

    status.textContent =
      "Erreur caméra ou MediaPipe. Vérifie la connexion et les autorisations.";

    stopCamera();
  }
}

function stopCamera() {
  cameraRunning = false;

  if (animationId !== null) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }

  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }

  if (poseLandmarker) {
    poseLandmarker.close();
    poseLandmarker = null;
  }

  const placeholder = document.getElementById("cameraPlaceholder");

  if (placeholder) {
    placeholder.innerHTML =
      "<span>📷</span><p>Caméra inactive</p>";
  }

  const status = document.getElementById("cameraStatus");

  if (status) {
    status.textContent = "En attente de la caméra";
  }
}

function finishWorkout() {
  if (workoutCount <= 0) {
    alert("Réalise au moins une pompe avant de terminer !");
    return;
  }

  const session = {
    id: Date.now(),
    date: getToday(),
    time: new Date().toLocaleTimeString("fr-FR"),
    count: workoutCount,
    xp: workoutCount
  };

  data.sessions.push(session);
  data.totalXP += workoutCount;
  data.lastWorkout = getToday();

  saveData();

  stopCamera();
  workoutCount = 0;

  updateDashboard();

  alert("Bravo ! Série enregistrée ! 💪");

  showPage("homePage", document.querySelectorAll(".nav-item")[0]);
}

function updateHistory() {
  const container = document.getElementById("historyList");

  if (!data.sessions.length) {
    container.innerHTML =
      '<p class="empty-message">Tes premières séries apparaîtront ici.</p>';
    return;
  }

  container.innerHTML = "";

  [...data.sessions].reverse().forEach(session => {
    const item = document.createElement("div");
    item.className = "history-item";

    const details = document.createElement("div");
    const date = document.createElement("strong");

    date.textContent = new Date(
      session.date + "T12:00:00"
    ).toLocaleDateString("fr-FR");

    const time = document.createElement("small");
    time.textContent = session.time;

    details.append(date, time);

    const result = document.createElement("strong");
    result.textContent = session.count + " 💪";

    item.append(details, result);
    container.appendChild(item);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  updateDashboard();
  saveData();
});

window.addEventListener("beforeunload", stopCamera);

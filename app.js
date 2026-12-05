
const STORAGE_KEY = "pompeChallengeData";

const DAILY_GOAL = 10;

let workoutCount = 0;
let cameraStream = null;

function loadData() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch (error) {
    console.error("Erreur de lecture", error);
  }

  return {
    sessions: [],
    totalXP: 0,
    lastWorkout: null
  };
}

let data = loadData();

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function getToday() {
  return new Date().toLocaleDateString("fr-CA");
}

function getTotalPushups() {
  return data.sessions.reduce(
    (total, session) => total + session.count,
    0
  );
}

function getTodayPushups() {
  return data.sessions
    .filter(session => session.date === getToday())
    .reduce((total, session) => total + session.count, 0);
}

function getBestSet() {
  return data.sessions.reduce(
    (best, session) => Math.max(best, session.count),
    0
  );
}

function getLevel() {
  return Math.floor(data.totalXP / 100) + 1;
}

function getStreak() {
  const dates = [...new Set(
    data.sessions.map(session => session.date)
  )].sort().reverse();

  if (!dates.length) return 0;

  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  const todayString = today.toLocaleDateString("fr-CA");
  const yesterdayString = yesterday.toLocaleDateString("fr-CA");

  if (dates[0] !== todayString &&
      dates[0] !== yesterdayString) {
    return 0;
  }

  let streak = 0;
  let expected = new Date(dates[0] + "T12:00:00");

  for (const date of dates) {
    const expectedString = expected.toLocaleDateString("fr-CA");

    if (date !== expectedString) break;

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

  document.getElementById("levelBadge").textContent =
    "NIVEAU " + level;

  document.getElementById("levelName").textContent =
    getLevelName(level);

  const xpInLevel = data.totalXP % 100;

  document.getElementById("xpProgress").textContent =
    xpInLevel + " / 100 XP";

  document.getElementById("xpBar").style.width =
    xpInLevel + "%";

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

function getLevelName(level) {
  if (level >= 20) return "Légende";
  if (level >= 15) return "Champion";
  if (level >= 10) return "Expert";
  if (level >= 5) return "Confirmé";
  if (level >= 3) return "Intermédiaire";
  return "Débutant";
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
  workoutCount = 0;

  document.getElementById("liveCounter").textContent = "0";

  showPage(
    "workoutPage",
    document.querySelectorAll(".nav-item")[1]
  );

  document.getElementById("cameraStatus").textContent =
    "Prêt pour ton entraînement !";
}

function addPushup() {
  workoutCount++;

  document.getElementById("liveCounter").textContent =
    workoutCount;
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

  showPage(
    "homePage",
    document.querySelectorAll(".nav-item")[0]
  );
}

async function startCamera() {
  const status = document.getElementById("cameraStatus");

  if (!navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia) {
    status.textContent =
      "Caméra indisponible. Vérifie que le site utilise HTTPS.";
    return;
  }

  try {
    cameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user"
      },
      audio: false
    });

    status.textContent =
      "Caméra activée. Le comptage automatique sera intégré à l'étape suivante.";

    const placeholder =
      document.getElementById("cameraPlaceholder");

    placeholder.innerHTML = "";

    const video = document.createElement("video");
    video.autoplay = true;
    video.playsInline = true;
    video.muted = true;
    video.srcObject = cameraStream;
    video.style.width = "100%";
    video.style.maxHeight = "300px";
    video.style.objectFit = "contain";
    video.style.borderRadius = "12px";

    placeholder.appendChild(video);

  } catch (error) {
    status.textContent =
      "Impossible d'accéder à la caméra. Vérifie les autorisations.";
  }
}

function stopCamera() {
  if (cameraStream) {
    cameraStream.getTracks().forEach(track => track.stop());
    cameraStream = null;
  }

  const placeholder =
    document.getElementById("cameraPlaceholder");

  if (placeholder) {
    placeholder.innerHTML =
      "<span>📷</span><p>Caméra inactive</p>";
  }

  document.getElementById("cameraStatus").textContent =
    "En attente de la caméra";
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

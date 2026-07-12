import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";

const slides = [
  {
    title: "Welcome to the Virtual Science Classroom",
    bullets: [
      "Move around the room in first-person view.",
      "Walk near the board and press E to enlarge the lesson slide.",
      "The teacher controls the shared board for the whole class."
    ],
    footer: "Shared classroom orientation"
  },
  {
    title: "Learning Goals: Kinetic Particle Model",
    bullets: [
      "Compare the arrangement and movement of particles in solids, liquids and gases.",
      "Relate temperature to the average kinetic energy of particles.",
      "Explain changes of state using energy transfer."
    ],
    footer: "Secondary Science"
  },
  {
    title: "Particles in a Solid",
    bullets: [
      "Particles are closely packed in a regular arrangement.",
      "They vibrate continuously about fixed positions.",
      "Strong attractive forces hold the particles together."
    ],
    footer: "Key idea: fixed positions do not mean motionless particles"
  },
  {
    title: "Heating a Substance",
    bullets: [
      "Energy is transferred to the particles.",
      "Their average kinetic energy increases.",
      "The particles move or vibrate faster, so temperature rises."
    ],
    footer: "Internal energy includes kinetic and potential energy"
  },
  {
    title: "During Melting",
    bullets: [
      "Temperature remains constant while melting occurs.",
      "Transferred energy is used to overcome attractive forces.",
      "Particle potential energy increases as separation changes."
    ],
    footer: "A plateau does not mean that no energy is transferred"
  },
  {
    title: "Check for Understanding",
    question: "Why can the internal energy of a substance increase even when its temperature remains constant during melting?",
    footer: "Discuss with a partner, then send your answer in class chat"
  }
];

const state = {
  socket: null,
  me: null,
  room: "",
  role: "student",
  slideIndex: 0,
  joined: false,
  players: new Map(),
  avatars: new Map(),
  keys: new Set(),
  touchMove: new Set(),
  modalOpen: false,
  mobileLooking: false,
  lastMoveSent: 0
};

const ui = {
  joinScreen: document.querySelector("#joinScreen"),
  joinButton: document.querySelector("#joinButton"),
  joinStatus: document.querySelector("#joinStatus"),
  nameInput: document.querySelector("#nameInput"),
  roomInput: document.querySelector("#roomInput"),
  hud: document.querySelector("#hud"),
  roomLabel: document.querySelector("#roomLabel"),
  roleLabel: document.querySelector("#roleLabel"),
  connectionLabel: document.querySelector("#connectionLabel"),
  participantCount: document.querySelector("#participantCount"),
  participantList: document.querySelector("#participantList"),
  teacherPanel: document.querySelector("#teacherPanel"),
  prevSlide: document.querySelector("#prevSlide"),
  nextSlide: document.querySelector("#nextSlide"),
  slideCounter: document.querySelector("#slideCounter"),
  interactPrompt: document.querySelector("#interactPrompt"),
  slideModal: document.querySelector("#slideModal"),
  largeSlide: document.querySelector("#largeSlide"),
  closeSlide: document.querySelector("#closeSlide"),
  modalPrev: document.querySelector("#modalPrev"),
  modalNext: document.querySelector("#modalNext"),
  modalCounter: document.querySelector("#modalCounter"),
  pauseScreen: document.querySelector("#pauseScreen"),
  resumeButton: document.querySelector("#resumeButton"),
  chatPanel: document.querySelector("#chatPanel"),
  chatMessages: document.querySelector("#chatMessages"),
  chatForm: document.querySelector("#chatForm"),
  chatInput: document.querySelector("#chatInput"),
  toggleChat: document.querySelector("#toggleChat"),
  touchRead: document.querySelector("#touchRead")
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9d4ec);
scene.fog = new THREE.Fog(0xb9d4ec, 18, 40);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 100);
camera.position.set(0, 1.65, 6.2);
camera.rotation.order = "YXZ";

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.querySelector("#game").appendChild(renderer.domElement);

const controls = new PointerLockControls(camera, renderer.domElement);
const isCoarsePointer = matchMedia("(pointer: coarse)").matches;

let yaw = 0;
let pitch = 0;
let boardMesh;
let boardTexture;
const clock = new THREE.Clock();
const colliders = [];

function material(color, roughness = 0.72, metalness = 0.02) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addBox({
  position, size, color, rotation = [0,0,0], cast = true, receive = true, collider = false,
  roughness = 0.72, metalness = 0.02
}) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size[0], size[1], size[2]),
    material(color, roughness, metalness)
  );
  mesh.position.set(...position);
  mesh.rotation.set(...rotation);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  scene.add(mesh);
  if (collider) {
    colliders.push(new THREE.Box3().setFromObject(mesh).expandByScalar(0.08));
  }
  return mesh;
}

function addClassroom() {
  const hemi = new THREE.HemisphereLight(0xeaf5ff, 0x766c5b, 1.5);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 9, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -14;
  sun.shadow.camera.right = 14;
  sun.shadow.camera.top = 12;
  sun.shadow.camera.bottom = -12;
  scene.add(sun);

  addBox({ position:[0,-0.12,0], size:[24,0.24,18], color:0xc9b99a, cast:false, receive:true });
  addBox({ position:[0,4.25,0], size:[24,0.22,18], color:0xf3efe5, cast:false, receive:true });

  addBox({ position:[0,2.05,-9], size:[24,4.1,0.24], color:0xe7e1d5, collider:true });
  addBox({ position:[0,2.05,9], size:[24,4.1,0.24], color:0xe7e1d5, collider:true });
  addBox({ position:[-12,2.05,0], size:[0.24,4.1,18], color:0xe7e1d5, collider:true });
  addBox({ position:[12,2.05,0], size:[0.24,4.1,18], color:0xe7e1d5, collider:true });

  // Front feature wall and teaching platform
  addBox({ position:[0,0.08,-7.4], size:[10.8,0.16,2.6], color:0x8d7865, receive:true });
  addBox({ position:[-4.7,1.12,-6.4], size:[1.45,0.12,0.8], color:0x886346, collider:true });
  addBox({ position:[-4.7,0.58,-6.4], size:[0.7,1.0,0.55], color:0x735139, collider:true });

  // Board frame and board
  addBox({ position:[0,2.62,-8.77], size:[7.75,4.5,0.16], color:0x202d38, cast:true });
  const boardCanvas = document.createElement("canvas");
  boardCanvas.width = 1600;
  boardCanvas.height = 900;
  boardTexture = new THREE.CanvasTexture(boardCanvas);
  boardTexture.colorSpace = THREE.SRGBColorSpace;
  boardTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();

  boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(7.4, 4.16),
    new THREE.MeshBasicMaterial({ map: boardTexture })
  );
  boardMesh.position.set(0, 2.62, -8.675);
  scene.add(boardMesh);

  // Ceiling lights
  for (const x of [-7.5, -2.5, 2.5, 7.5]) {
    for (const z of [-4.5, 0, 4.5]) {
      const lightPanel = addBox({
        position:[x,4.08,z], size:[2.0,0.07,0.55], color:0xfef7dd,
        cast:false, receive:false
      });
      lightPanel.material.emissive = new THREE.Color(0xfff1bd);
      lightPanel.material.emissiveIntensity = 0.55;
    }
  }

  // Windows and exterior light
  for (const z of [-5.8, -1.9, 2, 5.9]) {
    const frame = addBox({ position:[-11.82,2.3,z], size:[0.13,2.55,3.2], color:0x42586b, cast:false });
    const glass = addBox({ position:[-11.72,2.3,z], size:[0.04,2.25,2.9], color:0x8cc3e6, cast:false });
    glass.material.transparent = true;
    glass.material.opacity = 0.78;
    glass.material.roughness = 0.15;
  }

  // Door
  addBox({ position:[9.6,1.55,8.78], size:[2.2,3.1,0.16], color:0x744d34, collider:true });
  addBox({ position:[10.35,1.55,8.58], size:[0.1,0.1,0.1], color:0xd6b25f, metalness:0.65 });

  // Desks and chairs
  const deskXs = [-7.1, -2.4, 2.4, 7.1];
  const deskZs = [-3.5, -0.5, 2.5, 5.5];
  for (const z of deskZs) {
    for (const x of deskXs) {
      addDesk(x, z);
    }
  }

  // Posters
  addPoster(11.84, 2.55, -4.8, Math.PI/2, "ASK\nWHY");
  addPoster(11.84, 2.55, 0, Math.PI/2, "TEST\nIDEAS");
  addPoster(11.84, 2.55, 4.8, Math.PI/2, "EXPLAIN\nEVIDENCE");

  // Decorative clock
  const clockFace = new THREE.Mesh(
    new THREE.CylinderGeometry(0.48, 0.48, 0.12, 48),
    material(0xf6f2e8)
  );
  clockFace.rotation.x = Math.PI/2;
  clockFace.position.set(8.4,3.22,-8.78);
  clockFace.castShadow = true;
  scene.add(clockFace);

  updateBoard();
}

function addDesk(x, z) {
  addBox({ position:[x,0.82,z], size:[2.25,0.16,1.08], color:0xb9824f, collider:true });
  for (const dx of [-0.9,0.9]) {
    for (const dz of [-0.38,0.38]) {
      addBox({ position:[x+dx,0.4,z+dz], size:[0.1,0.8,0.1], color:0x394551, collider:true });
    }
  }

  addBox({ position:[x,0.49,z+1.05], size:[1.18,0.12,0.96], color:0x4b7394, collider:true });
  addBox({ position:[x,1.02,z+1.42], size:[1.18,1.05,0.12], color:0x4b7394, collider:true });
  for (const dx of [-0.45,0.45]) {
    addBox({ position:[x+dx,0.22,z+1.05], size:[0.09,0.48,0.09], color:0x35414b, collider:true });
  }
}

function addPoster(x, y, z, rotY, text) {
  const canvas = document.createElement("canvas");
  canvas.width = 500;
  canvas.height = 700;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f6f0df";
  ctx.fillRect(0,0,500,700);
  ctx.fillStyle = "#315f95";
  ctx.fillRect(0,0,500,70);
  ctx.fillStyle = "#20364f";
  ctx.textAlign = "center";
  ctx.font = "bold 88px Arial";
  const parts = text.split("\n");
  parts.forEach((line, i) => ctx.fillText(line, 250, 300 + i*115));
  ctx.fillStyle = "#d59d42";
  ctx.fillRect(80,560,340,24);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7,2.38),
    new THREE.MeshBasicMaterial({ map:texture })
  );
  mesh.position.set(x,y,z);
  mesh.rotation.y = rotY;
  scene.add(mesh);
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, bullet = false) {
  const words = text.split(" ");
  let line = "";
  let currentY = y;
  for (let n = 0; n < words.length; n++) {
    const testLine = line + words[n] + " ";
    if (ctx.measureText(testLine).width > maxWidth && n > 0) {
      ctx.fillText((bullet && currentY === y ? "• " : "  ") + line.trim(), x, currentY);
      line = words[n] + " ";
      currentY += lineHeight;
    } else {
      line = testLine;
    }
  }
  ctx.fillText((bullet && currentY === y ? "• " : "  ") + line.trim(), x, currentY);
  return currentY + lineHeight;
}

function drawSlideToCanvas(slide) {
  const canvas = boardTexture.image;
  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0,0,1600,900);
  gradient.addColorStop(0, "#f8f5eb");
  gradient.addColorStop(1, "#eef4f8");
  ctx.fillStyle = gradient;
  ctx.fillRect(0,0,1600,900);

  ctx.fillStyle = "#315f95";
  ctx.fillRect(0,0,1600,68);
  ctx.fillStyle = "#e3ae50";
  ctx.fillRect(0,68,1600,12);

  ctx.fillStyle = "#315f95";
  ctx.font = "bold 24px Arial";
  ctx.letterSpacing = "3px";
  ctx.fillText(`VIRTUAL SCIENCE CLASSROOM  •  SLIDE ${state.slideIndex + 1}`, 92, 126);

  ctx.fillStyle = "#16283d";
  ctx.font = "bold 66px Arial";
  let y = wrapText(ctx, slide.title, 92, 210, 1410, 78, false) + 20;

  if (slide.bullets) {
    ctx.fillStyle = "#243b53";
    ctx.font = "36px Arial";
    for (const bullet of slide.bullets) {
      y = wrapText(ctx, bullet, 118, y + 20, 1360, 52, true);
    }
  }

  if (slide.question) {
    ctx.fillStyle = "rgba(226,164,60,0.18)";
    roundRect(ctx, 92, 315, 1416, 300, 28);
    ctx.fill();
    ctx.fillStyle = "#704813";
    ctx.font = "bold 45px Arial";
    wrapText(ctx, slide.question, 140, 405, 1320, 63, false);
  }

  ctx.fillStyle = "#5f7184";
  ctx.font = "24px Arial";
  ctx.fillText(slide.footer || "", 92, 842);
  boardTexture.needsUpdate = true;
}

function updateBoard() {
  drawSlideToCanvas(slides[state.slideIndex]);
  ui.slideCounter.textContent = `${state.slideIndex + 1} / ${slides.length}`;
  ui.modalCounter.textContent = `${state.slideIndex + 1} / ${slides.length}`;
  renderLargeSlide();
}

function renderLargeSlide() {
  const slide = slides[state.slideIndex];
  const body = slide.question
    ? `<div class="question">${escapeHtml(slide.question)}</div>`
    : `<ul>${slide.bullets.map(item => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
  ui.largeSlide.innerHTML = `
    <article class="slide-render">
      <div class="slide-number">VIRTUAL SCIENCE CLASSROOM • SLIDE ${state.slideIndex + 1}</div>
      <h2>${escapeHtml(slide.title)}</h2>
      ${body}
      <footer>${escapeHtml(slide.footer || "")}</footer>
    </article>`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&","&amp;")
    .replaceAll("<","&lt;")
    .replaceAll(">","&gt;")
    .replaceAll('"',"&quot;");
}

function createAvatar(player) {
  if (player.id === state.me?.id) return;
  const group = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 0.72, 6, 12),
    material(player.role === "teacher" ? 0xb84a4a : 0x3b73b3)
  );
  body.position.y = 1.0;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.25, 20, 14),
    material(0xe6b58c)
  );
  head.position.y = 1.75;
  head.castShadow = true;
  group.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.26, 20, 12, 0, Math.PI*2, 0, Math.PI/2),
    material(0x2b2420)
  );
  hair.position.y = 1.82;
  group.add(hair);

  const label = makeNameSprite(`${player.name}${player.role === "teacher" ? " • Teacher" : ""}`);
  label.position.set(0,2.25,0);
  group.add(label);

  group.position.set(player.x, 0, player.z);
  group.rotation.y = player.yaw || 0;
  scene.add(group);
  state.avatars.set(player.id, group);
}

function makeNameSprite(text) {
  const canvas = document.createElement("canvas");
  canvas.width = 600;
  canvas.height = 110;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "rgba(7,18,30,0.78)";
  ctx.roundRect(8,8,584,94,26);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 42px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text,300,56);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map:texture, transparent:true }));
  sprite.scale.set(2.55,0.47,1);
  return sprite;
}

function removeAvatar(id) {
  const avatar = state.avatars.get(id);
  if (!avatar) return;
  scene.remove(avatar);
  avatar.traverse(obj => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material?.map) obj.material.map.dispose();
    if (obj.material) obj.material.dispose();
  });
  state.avatars.delete(id);
}

function rebuildParticipants(players) {
  state.players.clear();
  for (const player of players) state.players.set(player.id, player);

  for (const [id] of state.avatars) {
    if (!state.players.has(id)) removeAvatar(id);
  }
  for (const player of state.players.values()) {
    if (player.id !== state.me?.id && !state.avatars.has(player.id)) createAvatar(player);
  }

  const sorted = [...state.players.values()].sort((a,b) => {
    if (a.role !== b.role) return a.role === "teacher" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  ui.participantCount.textContent = `${sorted.length} participant${sorted.length === 1 ? "" : "s"}`;
  ui.participantList.innerHTML = sorted.map(p => `
    <div class="person-row">
      <span>${escapeHtml(p.name)}${p.id === state.me?.id ? " (you)" : ""}</span>
      <span class="person-role">${p.role}</span>
    </div>`).join("");
}

function connectToRoom() {
  const name = ui.nameInput.value.trim() || (document.querySelector('input[name="role"]:checked').value === "teacher" ? "Teacher" : "Student");
  const room = ui.roomInput.value.trim().toUpperCase() || "SCIENCE";
  const requestedRole = document.querySelector('input[name="role"]:checked').value;

  ui.joinButton.disabled = true;
  ui.joinStatus.textContent = "Connecting to classroom…";

  state.socket = io();
  bindSocketEvents();

  state.socket.emit("join-room", { name, room, role: requestedRole }, response => {
    if (!response?.ok) {
      ui.joinStatus.textContent = "Unable to join the classroom.";
      ui.joinButton.disabled = false;
      return;
    }

    state.me = response.player;
    state.role = response.player.role;
    state.room = response.player.room;
    state.slideIndex = response.state.slideIndex || 0;
    state.joined = true;

    camera.position.set(response.player.x, 1.65, response.player.z);
    yaw = response.player.yaw ?? 0;
    camera.rotation.y = yaw;

    ui.joinScreen.classList.remove("open");
    ui.hud.hidden = false;
    ui.roomLabel.textContent = `Room ${state.room}`;
    ui.roleLabel.textContent = state.role;
    ui.teacherPanel.hidden = state.role !== "teacher";
    ui.modalPrev.hidden = state.role !== "teacher";
    ui.modalNext.hidden = state.role !== "teacher";
    ui.joinStatus.textContent = response.note || "";
    updateBoard();
    rebuildParticipants(response.state.players);
    ui.connectionLabel.textContent = "Connected";

    if (!isCoarsePointer) {
      controls.lock();
    }
  });
}

function bindSocketEvents() {
  state.socket.on("connect", () => {
    ui.connectionLabel.textContent = "Connected";
  });

  state.socket.on("disconnect", () => {
    ui.connectionLabel.textContent = "Disconnected";
  });

  state.socket.on("room-state", room => {
    if (!room) return;
    state.slideIndex = room.slideIndex ?? state.slideIndex;
    rebuildParticipants(room.players || []);
    updateBoard();
  });

  state.socket.on("player-joined", player => {
    state.players.set(player.id, player);
    if (!state.avatars.has(player.id)) createAvatar(player);
    rebuildParticipants([...state.players.values()]);
    addChatLine("System", `${player.name} joined the classroom.`);
  });

  state.socket.on("player-left", id => {
    const player = state.players.get(id);
    state.players.delete(id);
    removeAvatar(id);
    rebuildParticipants([...state.players.values()]);
    if (player) addChatLine("System", `${player.name} left the classroom.`);
  });

  state.socket.on("player-moved", move => {
    const player = state.players.get(move.id);
    if (player) Object.assign(player, move);
    const avatar = state.avatars.get(move.id);
    if (avatar) {
      avatar.position.set(move.x, 0, move.z);
      avatar.rotation.y = move.yaw || 0;
    }
  });

  state.socket.on("slide-changed", index => {
    state.slideIndex = index;
    updateBoard();
  });

  state.socket.on("chat-message", payload => {
    addChatLine(payload.name, payload.message, payload.role);
  });
}

function addChatLine(name, message, role = "") {
  const line = document.createElement("div");
  line.className = "chat-line";
  line.innerHTML = `<strong>${escapeHtml(name)}${role === "teacher" ? " • Teacher" : ""}:</strong> ${escapeHtml(message)}`;
  ui.chatMessages.appendChild(line);
  ui.chatMessages.scrollTop = ui.chatMessages.scrollHeight;
}

function requestSlide(index) {
  if (state.role !== "teacher") return;
  const clamped = Math.max(0, Math.min(slides.length - 1, index));
  state.socket.emit("change-slide", clamped);
}

function openSlide() {
  if (!state.joined) return;
  state.modalOpen = true;
  ui.slideModal.classList.add("open");
  ui.pauseScreen.classList.remove("open");
  if (controls.isLocked) controls.unlock();
  renderLargeSlide();
}

function closeSlide() {
  state.modalOpen = false;
  ui.slideModal.classList.remove("open");
  if (!isCoarsePointer) controls.lock();
}

function canReadBoard() {
  const boardPos = new THREE.Vector3(0, 2.3, -8.5);
  const distance = camera.position.distanceTo(boardPos);
  if (distance > 7.2) return false;

  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  const toBoard = boardPos.clone().sub(camera.position).normalize();
  return direction.dot(toBoard) > 0.42;
}

function wouldCollide(next) {
  const playerBox = new THREE.Box3(
    new THREE.Vector3(next.x - 0.28, 0.05, next.z - 0.28),
    new THREE.Vector3(next.x + 0.28, 1.9, next.z + 0.28)
  );
  return colliders.some(box => box.intersectsBox(playerBox));
}

function updateMovement(delta) {
  if (!state.joined || state.modalOpen) return;
  const allowed = isCoarsePointer || controls.isLocked;
  if (!allowed) return;

  const forwardPressed = state.keys.has("KeyW") || state.keys.has("ArrowUp") || state.touchMove.has("forward");
  const backPressed = state.keys.has("KeyS") || state.keys.has("ArrowDown") || state.touchMove.has("back");
  const leftPressed = state.keys.has("KeyA") || state.keys.has("ArrowLeft") || state.touchMove.has("left");
  const rightPressed = state.keys.has("KeyD") || state.keys.has("ArrowRight") || state.touchMove.has("right");
  const sprint = state.keys.has("ShiftLeft") || state.keys.has("ShiftRight");

  let forwardAmount = Number(forwardPressed) - Number(backPressed);
  let rightAmount = Number(rightPressed) - Number(leftPressed);
  if (!forwardAmount && !rightAmount) return;

  const length = Math.hypot(forwardAmount, rightAmount) || 1;
  forwardAmount /= length;
  rightAmount /= length;

  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();

  const speed = sprint ? 5.2 : 3.15;
  const movement = forward.multiplyScalar(forwardAmount).add(right.multiplyScalar(rightAmount)).multiplyScalar(speed * delta);
  const current = camera.position.clone();

  const tryX = current.clone();
  tryX.x += movement.x;
  if (!wouldCollide(tryX)) camera.position.x = tryX.x;

  const tryZ = camera.position.clone();
  tryZ.z += movement.z;
  if (!wouldCollide(tryZ)) camera.position.z = tryZ.z;

  camera.position.x = THREE.MathUtils.clamp(camera.position.x, -11.3, 11.3);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, -8.3, 8.3);
  camera.position.y = 1.65;
}

function sendMovement(now) {
  if (!state.socket?.connected || !state.me || now - state.lastMoveSent < 65) return;
  state.lastMoveSent = now;
  state.socket.emit("player-move", {
    x: camera.position.x,
    y: 1.65,
    z: camera.position.z,
    yaw: camera.rotation.y
  });
}

function animate(now = 0) {
  requestAnimationFrame(animate);
  const delta = Math.min(clock.getDelta(), 0.05);
  updateMovement(delta);

  if (state.joined) {
    ui.interactPrompt.style.display = canReadBoard() && !state.modalOpen ? "block" : "none";
    sendMovement(now);
  }

  renderer.render(scene, camera);
}

ui.joinButton.addEventListener("click", connectToRoom);
ui.nameInput.addEventListener("keydown", event => {
  if (event.key === "Enter") connectToRoom();
});
ui.roomInput.addEventListener("keydown", event => {
  if (event.key === "Enter") connectToRoom();
});

ui.prevSlide.addEventListener("click", () => requestSlide(state.slideIndex - 1));
ui.nextSlide.addEventListener("click", () => requestSlide(state.slideIndex + 1));
ui.modalPrev.addEventListener("click", () => requestSlide(state.slideIndex - 1));
ui.modalNext.addEventListener("click", () => requestSlide(state.slideIndex + 1));
ui.closeSlide.addEventListener("click", closeSlide);
ui.touchRead.addEventListener("click", () => {
  if (canReadBoard()) openSlide();
});

ui.resumeButton.addEventListener("click", () => {
  ui.pauseScreen.classList.remove("open");
  controls.lock();
});

ui.toggleChat.addEventListener("click", () => {
  ui.chatPanel.classList.toggle("minimised");
  ui.toggleChat.textContent = ui.chatPanel.classList.contains("minimised") ? "+" : "−";
});

ui.chatForm.addEventListener("submit", event => {
  event.preventDefault();
  const message = ui.chatInput.value.trim();
  if (!message || !state.socket) return;
  state.socket.emit("chat-message", message);
  ui.chatInput.value = "";
  if (!isCoarsePointer && !state.modalOpen) controls.lock();
});

controls.addEventListener("lock", () => {
  ui.pauseScreen.classList.remove("open");
});

controls.addEventListener("unlock", () => {
  if (state.joined && !state.modalOpen && document.activeElement !== ui.chatInput) {
    ui.pauseScreen.classList.add("open");
  }
});

renderer.domElement.addEventListener("click", () => {
  if (state.joined && !isCoarsePointer && !state.modalOpen && !controls.isLocked) controls.lock();
});

addEventListener("keydown", event => {
  if (document.activeElement === ui.chatInput) {
    if (event.key === "Escape") ui.chatInput.blur();
    return;
  }

  state.keys.add(event.code);

  if (event.code === "KeyE" && canReadBoard()) openSlide();

  if (state.role === "teacher" && !state.modalOpen) {
    if (event.code === "ArrowLeft") requestSlide(state.slideIndex - 1);
    if (event.code === "ArrowRight") requestSlide(state.slideIndex + 1);
  }

  if (event.code === "Enter" && state.joined) {
    ui.chatInput.focus();
    if (controls.isLocked) controls.unlock();
  }
});

addEventListener("keyup", event => state.keys.delete(event.code));

for (const button of document.querySelectorAll("[data-move]")) {
  const move = button.dataset.move;
  const start = event => {
    event.preventDefault();
    state.touchMove.add(move);
  };
  const stop = event => {
    event.preventDefault();
    state.touchMove.delete(move);
  };
  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("pointerleave", stop);
}

let touchLookId = null;
let lastTouchX = 0;
let lastTouchY = 0;

renderer.domElement.addEventListener("pointerdown", event => {
  if (!isCoarsePointer || state.modalOpen) return;
  if (event.clientX < innerWidth * 0.38) return;
  touchLookId = event.pointerId;
  lastTouchX = event.clientX;
  lastTouchY = event.clientY;
  renderer.domElement.setPointerCapture(event.pointerId);
});

renderer.domElement.addEventListener("pointermove", event => {
  if (!isCoarsePointer || event.pointerId !== touchLookId || state.modalOpen) return;
  const dx = event.clientX - lastTouchX;
  const dy = event.clientY - lastTouchY;
  lastTouchX = event.clientX;
  lastTouchY = event.clientY;
  yaw -= dx * 0.005;
  pitch -= dy * 0.004;
  pitch = THREE.MathUtils.clamp(pitch, -1.25, 1.25);
  camera.rotation.set(pitch, yaw, 0, "YXZ");
});

renderer.domElement.addEventListener("pointerup", event => {
  if (event.pointerId === touchLookId) touchLookId = null;
});

addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

addClassroom();
animate();

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

// ===== TRIGGER LIST =====
const TRIGGER_LIST = [
  { id: 'sexual_assault', label: 'Sexual assault / sexual violence' },
  { id: 'child_harm', label: 'Harm to children' },
  { id: 'animal_harm', label: 'Harm to animals' },
  { id: 'torture', label: 'Torture / prolonged suffering' },
  { id: 'sexual_content', label: 'Sexual content' },
  { id: 'body_horror', label: 'Body horror / grotesque descriptions' },
  { id: 'self_harm', label: 'Suicide / self-harm' },
  { id: 'gore', label: 'Graphic violence / gore' },
  { id: 'substance_abuse', label: 'Drug / alcohol abuse' },
  { id: 'claustrophobia', label: 'Enclosed spaces / being trapped' },
  { id: 'suffocation', label: 'Drowning / suffocation' },
  { id: 'religious_trauma', label: 'Religious / spiritual horror' },
  { id: 'cannibalism', label: 'Cannibalism' },
  { id: 'mind_control', label: 'Mind control / loss of autonomy' },
];

// ===== ROOM STATE =====
const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? generateRoomCode() : code;
}

function createRoom(hostId, hostName) {
  const code = generateRoomCode();
  const room = {
    code,
    hostId,
    players: new Map(),
    settings: {
      decisionMode: 'majority',
      gameLength: 'medium',
      triggers: [],
    },
    state: {
      phase: 'lobby', // lobby, character_creation, playing, ended
      candles: 10,
      scenario: null,
      scenarioKey: '',
      npcs: [],
      flags: {},
      scene: 0,
      darkened: false,
      currentChoiceId: 0,
      votes: new Map(),
      voteOptions: [],
      votePrompt: '',
      activePlayerId: null, // for turn-based moments
      narrativeLog: [],
      dicePool: 6,
      sceneList: [],
      sceneIndex: 0,
    },
    turnIndex: 0,
    createdAt: Date.now(),
  };
  rooms.set(code, room);
  return room;
}

function addPlayer(room, socketId, name) {
  room.players.set(socketId, {
    id: socketId,
    name,
    character: null,
    ready: false,
    connected: true,
    hopeDice: 2,
  });
}

function getPlayersArray(room) {
  return Array.from(room.players.values()).map(p => ({
    id: p.id,
    name: p.name,
    character: p.character,
    ready: p.ready,
    connected: p.connected,
    hopeDice: p.hopeDice,
    isHost: p.id === room.hostId,
  }));
}

function broadcastState(room) {
  const players = getPlayersArray(room);
  io.to(room.code).emit('room_state', {
    code: room.code,
    players,
    settings: { ...room.settings },
    state: {
      ...room.state,
      votes: Object.fromEntries(room.state.votes),
      voteCount: room.state.votes.size,
      totalPlayers: room.players.size,
    },
  });
}

// ===== SCENARIO DATA =====
const SCENARIOS = {
  the_hospital: {
    name: "The Last Ward",
    intro: [
      "St. Albans Hospital. Three floors of concrete and flickering emergency lights.",
      "The backup generator has maybe six hours left. The ground floor is overrun\u2014you can hear Them down there, that wet scraping sound They make.",
      "You and a handful of survivors are barricaded on the third floor.",
      "Someone on the radio said there\u2019s an evacuation point at the harbor, twelve blocks north. Twelve blocks of pure darkness."
    ],
    npcs: [
      { name: "Dr. Rivas", desc: "a surgeon with steady hands and haunted eyes", alive: true, trust: 1 },
      { name: "Jenny", desc: "a teenager who hasn\u2019t spoken since the lights went out", alive: true, trust: 1 },
      { name: "Marcus", desc: "a security guard clutching a nearly-empty flashlight", alive: true, trust: 1 }
    ]
  },
  the_woods: {
    name: "The Ranger Station",
    intro: [
      "Blackpine National Forest. The ranger station was supposed to be safe\u2014thick walls, supplies, a radio tower.",
      "But the radio\u2019s been dead for two days and last night something tore the door off Cabin 4.",
      "There\u2019s a fire road that leads down to the highway, maybe three miles. A truck with half a tank of gas sits in the lot.",
      "The tree line is close. Too close. And the spaces between the trunks are darker than they should be."
    ],
    npcs: [
      { name: "Hale", desc: "the old ranger, one arm in a sling", alive: true, trust: 1 },
      { name: "Sophie", desc: "a hiker who stumbled in from the dark, shaking", alive: true, trust: 1 },
      { name: "Dev", desc: "a college kid with a hunting rifle and no experience", alive: true, trust: 1 }
    ]
  },
  the_bunker: {
    name: "The Underground",
    intro: [
      "An old Cold War bunker beneath a government building. Sealed. Safe.",
      "Or it was, until the lights started dying one by one.",
      "There are seventeen of you down here, but the air recycler is failing and the food ran out yesterday.",
      "The only way out is up\u2014through three levels of corridors where the emergency lighting has already gone dark. Something got in. You can hear it breathing in the walls."
    ],
    npcs: [
      { name: "Colonel Voss", desc: "military, used to giving orders no one follows anymore", alive: true, trust: 1 },
      { name: "Lin", desc: "an engineer who knows every inch of this bunker", alive: true, trust: 1 },
      { name: "Petra", desc: "a civilian who keeps reciting poetry under her breath", alive: true, trust: 1 }
    ]
  },
  the_ship: {
    name: "The Iron Casket",
    intro: [
      "A cargo ship adrift in a black ocean. The engines died three days ago.",
      "Something is in the water — and something else is in the hold.",
      "The emergency raft fits four. There are seven of you.",
      "The waves sound wrong. Like breathing."
    ],
    npcs: [
      { name: "First Mate Okoro", desc: "steady but hiding something", alive: true, trust: 1 },
      { name: "Cook Yeva", desc: "pragmatic, keeps a cleaver close", alive: true, trust: 1 },
      { name: "Deckhand Tomás", desc: "young, seasick, terrified", alive: true, trust: 1 }
    ]
  },
  the_school: {
    name: "The Last Bell",
    intro: [
      "An elementary school. You came for the supplies — canned food in the cafeteria, first aid in the nurse\u2019s office.",
      "But the doors locked behind you and the PA system keeps crackling with a voice that isn\u2019t human.",
      "The windows are painted black from the outside.",
      "Something is here with you. Between the classrooms. In the halls."
    ],
    npcs: [
      { name: "Officer Tate", desc: "off-duty cop, out of ammo", alive: true, trust: 1 },
      { name: "Miriam", desc: "librarian who refuses to leave the books", alive: true, trust: 1 },
      { name: "Sam", desc: "a custodian who knows every passage in the building", alive: true, trust: 1 }
    ]
  },
  the_subway: {
    name: "The Last Stop",
    intro: [
      "Line 6, somewhere between stations. The train stopped twenty minutes ago.",
      "The lights in the next car went out, then the one after that. Something is moving car by car toward you.",
      "The emergency exit leads to the tunnels. The tunnels lead to the dark.",
      "You can hear Them in the walls of the tunnel, tapping."
    ],
    npcs: [
      { name: "Driver Alexei", desc: "locked in the cab, talking through the intercom", alive: true, trust: 1 },
      { name: "Nurse Priya", desc: "commuter with a medical bag", alive: true, trust: 1 },
      { name: "Old Man Harlan", desc: "blind, but he can hear Them", alive: true, trust: 1 }
    ]
  },
  the_church: {
    name: "The Congregation",
    intro: [
      "St. Michael\u2019s Cathedral. The stained glass held Them back for three days — something about the colored light.",
      "But the glass is cracking. When the last window breaks, the dark comes in.",
      "The catacombs beneath might lead out — or deeper in.",
      "Father Brennan says the glass was blessed. Sister Ana says it doesn\u2019t matter why it works, only that it\u2019s failing."
    ],
    npcs: [
      { name: "Father Brennan", desc: "faith shaken but unbroken", alive: true, trust: 1 },
      { name: "Sister Ana", desc: "quiet, knows the catacombs", alive: true, trust: 1 },
      { name: "Deacon Wells", desc: "built barricades, muscles and panic", alive: true, trust: 1 }
    ]
  },
  the_lighthouse: {
    name: "The Beacon",
    intro: [
      "The lighthouse still works. One generator, one bulb, one beam cutting the dark.",
      "Survivors have been following the light here for days. But the fuel is almost gone.",
      "They gather thicker at the edges of the beam each night.",
      "When the light dies, so does hope."
    ],
    npcs: [
      { name: "Keeper Maren", desc: "elderly, knows the light is failing", alive: true, trust: 1 },
      { name: "Zara", desc: "arrived yesterday, won\u2019t say what she saw", alive: true, trust: 1 },
      { name: "Corporal Jin", desc: "military, injured leg, has a radio that might still work", alive: true, trust: 1 }
    ]
  }
};

// ===== RANDOM SCENARIO GENERATOR =====
function generateRandomScenario(triggers) {
  triggers = triggers || [];
  const hasChildHarm = triggers.includes('child_harm');
  const hasReligiousTrauma = triggers.includes('religious_trauma');

  const LOCATIONS = [
    { place: "an abandoned mall with flickering skylights", shortName: "The Dead Mall" },
    { place: "a highway rest stop surrounded by empty cars", shortName: "The Rest Stop" },
    { place: hasChildHarm
        ? "a medical research facility, sterile halls and locked wards"
        : "a children\u2019s hospital, small beds and painted walls",
      shortName: hasChildHarm ? "The Research Facility" : "The Children\u2019s Ward" },
    { place: "a radio station on the 40th floor of a skyscraper", shortName: "The Last Broadcast" },
    { place: "a farmhouse at the end of a dirt road, miles from anything", shortName: "The Farmhouse" },
    { place: "a museum of natural history, bones and glass everywhere", shortName: "The Museum of Bones" },
    { place: "a prison with the cells standing open", shortName: "The Open Prison" },
    { place: "a ferry terminal, boats visible but unreachable in the dark", shortName: "The Terminal" },
    { place: "a mountain ski lodge, snowbound and silent", shortName: "The Lodge" },
    { place: "a power plant, the last one still humming", shortName: "The Last Grid" },
  ];

  const THREATS = [
    "They move like shadows \u2014 you only see Them when the light catches Their edges.",
    "They make no sound, but you can feel Them watching, a pressure behind your eyes.",
    "They sing. A low, beautiful hum that makes you want to walk into the dark.",
    "They wear the faces of people you knew. But the eyes are wrong.",
    "They are cold. Where They pass, frost crawls across surfaces.",
    "They don\u2019t come for you directly \u2014 They take the light first, then the warmth, then the sound.",
  ];

  const GOALS = [
    "Reach the evacuation point somewhere to the north.",
    "Get the generator running before the last light dies.",
    "Find the radio and call for help \u2014 if anyone is still listening.",
    "Reach the vehicle and drive until you find daylight \u2014 if it still exists.",
    "Seal the breach before more of Them get in.",
  ];

  const NPC_NAMES = [
    "Rivera", "Chen", "Okafor", "Petrov", "Nakamura",
    "Santos", "Berg", "Afolabi", "Kim", "Torres",
    "Dubois", "Osei", "Walsh", "Phan", "Kovacs"
  ];

  const NPC_DESCS = [
    "a paramedic running on fumes and caffeine",
    "a retired soldier who hasn\u2019t held a weapon in years",
    "a college student clutching a dead phone",
    "a mechanic with grease-stained hands and steady nerves",
    hasReligiousTrauma
      ? "a philosopher who stopped believing three days ago"
      : "a priest who stopped praying three days ago",
    "a teacher who keeps counting heads",
    "a firefighter with a broken arm",
    "a nurse who hasn\u2019t slept in days",
    "a stranger who appeared from the dark and won\u2019t explain how",
    "an elderly person with a cane and an unsettling calm",
  ];

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function pickUnique(arr, count) {
    const shuffled = arr.slice().sort(() => Math.random() - 0.5);
    return shuffled.slice(0, count);
  }

  const location = pick(LOCATIONS);
  const threat = pick(THREATS);
  const goal = pick(GOALS);

  const npcNames = pickUnique(NPC_NAMES, 3);
  const npcDescs = pickUnique(NPC_DESCS, 3);
  const npcs = npcNames.map((name, i) => ({
    name, desc: npcDescs[i], alive: true, trust: 1
  }));

  const intro = [
    `You are in ${location.place}.`,
    threat,
    goal,
    `Three survivors are with you: ${npcs.map(n => `${n.name}, ${n.desc}`).join('; ')}.`,
  ];

  return {
    name: location.shortName,
    intro,
    npcs,
    isRandom: true,
  };
}

// Add "random" as a selectable scenario key
SCENARIOS['random'] = { name: "Unknown Darkness", intro: [], npcs: [], isRandom: true };

// Export the full scenario list (keys + names) for client display
function getScenarioList() {
  return Object.entries(SCENARIOS).map(([key, s]) => ({
    key,
    name: s.name,
    isRandom: !!s.isRandom,
  }));
}

// ===== DICE =====
function rollDice(pool) {
  const results = [];
  for (let i = 0; i < pool; i++) results.push(Math.floor(Math.random() * 6) + 1);
  const successes = results.filter(r => r === 6).length;
  return { results: results.sort((a, b) => b - a), successes };
}

// ===== CONTENT TRIGGER FILTERING =====
function narrateFiltered(room, text, triggerTag, altText, cls) {
  if (triggerTag && room.settings.triggers.includes(triggerTag)) {
    if (altText && altText.length > 0) {
      addNarration(room, altText, cls || '');
    }
    // If altText is null/empty, skip the narration entirely
    return;
  }
  addNarration(room, text, cls || '');
}

// ===== SCENE ENGINE (server-side) =====
// The server manages all game logic. Clients just vote and see results.

function addNarration(room, text, cls = '') {
  room.state.narrativeLog.push({ text, cls, ts: Date.now() });
  io.to(room.code).emit('narration', { text, cls });
}

// ===== GAME LENGTH / SCENE LIST =====
function getSceneList(room) {
  switch (room.settings.gameLength) {
    case 'short':
      return ['scene1', 'scene3', 'scene6'];
    case 'long':
      return ['scene1', 'scene2', 'scene3', 'scene4', 'scene5', 'scene6'];
    case 'medium':
    default:
      return ['scene1', 'scene2', 'scene3', 'scene5', 'scene6'];
  }
}

function getInitialCandles(room) {
  switch (room.settings.gameLength) {
    case 'short': return 6;
    case 'long': return 10;
    case 'medium':
    default: return 8;
  }
}

const SCENE_FUNCTIONS = {
  scene1,
  scene2,
  scene3,
  scene4,
  scene5,
  scene6,
};

function nextScene(room) {
  room.state.sceneIndex++;
  if (room.state.sceneIndex >= room.state.sceneList.length) {
    // No more scenes, game ends
    theEnd(room);
    return;
  }
  const sceneName = room.state.sceneList[room.state.sceneIndex];
  const fn = SCENE_FUNCTIONS[sceneName];
  if (fn) fn(room);
}

// ===== DECISION MODES =====

function startVote(room, prompt, options, callback) {
  const mode = room.settings.decisionMode;

  if (mode === 'turns') {
    // Rotate which single player makes the group decision
    const playerIds = getPlayerOrder(room);
    if (playerIds.length === 0) return;
    const deciderId = playerIds[room.turnIndex % playerIds.length];
    room.turnIndex++;

    // Use turn choice mechanism for the designated decider
    startTurnChoice(room, deciderId, prompt, options, callback);
    return;
  }

  // For majority and consensus, start a normal group vote
  room.state.currentChoiceId++;
  room.state.votes = new Map();
  room.state.voteOptions = options;
  room.state.votePrompt = prompt;
  room._voteCallback = callback;
  room._consensusRound = 1;
  room._consensusMode = (mode === 'consensus');

  io.to(room.code).emit('vote_start', {
    choiceId: room.state.currentChoiceId,
    prompt,
    options,
    timeout: 45000,
    decisionMode: mode,
  });
}

function startTurnChoice(room, playerId, prompt, options, callback) {
  room.state.currentChoiceId++;
  room.state.activePlayerId = playerId;
  room.state.voteOptions = options;
  room.state.votePrompt = prompt;
  room.state.votes = new Map();
  room._voteCallback = callback;
  room._consensusMode = false;
  io.to(room.code).emit('turn_choice', {
    choiceId: room.state.currentChoiceId,
    playerId,
    playerName: room.players.get(playerId)?.name || 'Someone',
    prompt,
    options,
    timeout: 60000,
  });
}

function resolveVote(room) {
  const tally = {};
  for (const [, choice] of room.state.votes) {
    tally[choice] = (tally[choice] || 0) + 1;
  }

  // Consensus mode check
  if (room._consensusMode && !room.state.activePlayerId) {
    const uniqueChoices = Object.keys(tally);
    if (uniqueChoices.length === 1) {
      // Unanimous - proceed
      const winner = parseInt(uniqueChoices[0]);
      const cb = room._voteCallback;
      room._voteCallback = null;
      room.state.activePlayerId = null;
      room._consensusMode = false;

      io.to(room.code).emit('vote_result', {
        winner,
        label: room.state.voteOptions[winner],
        tally,
        unanimous: true,
      });

      setTimeout(() => { if (cb) cb(winner); }, 1500);
      return;
    }

    // Not unanimous
    const round = room._consensusRound || 1;
    if (round < 3) {
      // Show the split and re-vote
      room._consensusRound = round + 1;
      const splitDesc = Object.entries(tally)
        .map(([choice, count]) => `"${room.state.voteOptions[parseInt(choice)]}" (${count} vote${count > 1 ? 's' : ''})`)
        .join(', ');

      io.to(room.code).emit('consensus_failed', {
        round,
        maxRounds: 3,
        tally,
        splitDescription: splitDesc,
      });

      // Re-vote with same options
      room.state.currentChoiceId++;
      room.state.votes = new Map();

      io.to(room.code).emit('vote_start', {
        choiceId: room.state.currentChoiceId,
        prompt: `[Round ${round + 1}/3] Consensus needed. Split was: ${splitDesc}. Vote again:`,
        options: room.state.voteOptions,
        timeout: 45000,
        decisionMode: 'consensus',
        consensusRound: round + 1,
      });
      return;
    }

    // After 3 failed rounds, fall back to majority
    addNarration(room, 'Consensus could not be reached. Falling back to majority vote.', 'system');
    room._consensusMode = false;
    // Fall through to majority resolution below
  }

  // Majority resolution (also used as consensus fallback)
  let maxVotes = 0;
  let winners = [];
  for (const [choice, count] of Object.entries(tally)) {
    if (count > maxVotes) { maxVotes = count; winners = [parseInt(choice)]; }
    else if (count === maxVotes) { winners.push(parseInt(choice)); }
  }
  const winner = winners[Math.floor(Math.random() * winners.length)];
  const cb = room._voteCallback;
  room._voteCallback = null;
  room.state.activePlayerId = null;

  io.to(room.code).emit('vote_result', {
    winner,
    label: room.state.voteOptions[winner],
    tally,
  });

  setTimeout(() => { if (cb) cb(winner); }, 1500);
}

function loseCandle(room, reason, callback) {
  room.state.candles--;
  if (reason) addNarration(room, reason);
  io.to(room.code).emit('candle_lost', {
    remaining: room.state.candles,
    reason: `A candle goes out \u2014 ${room.state.candles} remain`,
  });
  if (room.state.candles <= 0) {
    setTimeout(() => theEnd(room), 2500);
    return true;
  }
  if (callback) setTimeout(callback, 2500);
  return false;
}

function doAttempt(room, desc, difficulty, bonus, callback) {
  const pool = Math.max(1, room.state.dicePool + (bonus || 0));
  addNarration(room, desc);
  const roll = rollDice(pool);
  io.to(room.code).emit('dice_roll', { pool, results: roll.results, successes: roll.successes, difficulty });

  if (roll.successes >= difficulty) {
    setTimeout(() => callback(true), 1500);
  } else {
    // Check if any player wants to burn hope
    const playersWithHope = Array.from(room.players.values()).filter(p => p.hopeDice > 0);
    if (playersWithHope.length > 0) {
      setTimeout(() => {
        startVote(room, `The roll failed. Burn a hope die to reroll? (${playersWithHope.map(p => p.name + ':' + p.hopeDice).join(', ')} hope remaining)`, [
          "Burn a hope die to reroll",
          "Accept the failure"
        ], (choice) => {
          if (choice === 0) {
            // Find a player with hope to burn
            const donor = playersWithHope[0];
            donor.hopeDice--;
            addNarration(room, `${donor.name} digs deep, burning a hope die...`);
            broadcastState(room);
            const reroll = rollDice(pool);
            io.to(room.code).emit('dice_roll', { pool, results: reroll.results, successes: reroll.successes, difficulty });
            setTimeout(() => callback(reroll.successes >= difficulty), 1500);
          } else {
            callback(false);
          }
        });
      }, 1800);
    } else {
      setTimeout(() => callback(false), 1500);
    }
  }
}

function livingNpcs(room) {
  return room.state.npcs.filter(n => n.alive);
}

function getPlayerOrder(room) {
  return Array.from(room.players.keys());
}

function nextPlayer(room, currentId) {
  const order = getPlayerOrder(room);
  const idx = order.indexOf(currentId);
  return order[(idx + 1) % order.length];
}

// ===== GAME SCENES =====

function beginStory(room) {
  room.state.phase = 'playing';
  room.state.sceneList = getSceneList(room);
  room.state.sceneIndex = 0;
  room.state.candles = getInitialCandles(room);
  room.state.scene = 0;
  room.turnIndex = 0;
  let scenario;
  if (room.state.scenarioKey === 'random') {
    scenario = generateRandomScenario(room.settings.triggers);
    room.state.scenario = scenario;
  } else {
    scenario = SCENARIOS[room.state.scenarioKey];
  }
  room.state.npcs = scenario.npcs.map(n => ({ ...n }));

  // Apply child_harm trigger filter to Jenny's description
  if (room.state.scenarioKey === 'the_hospital') {
    const jenny = room.state.npcs.find(n => n.name === 'Jenny');
    if (jenny && room.settings.triggers.includes('child_harm')) {
      jenny.desc = "a young woman who hasn\u2019t spoken since the lights went out";
    }
  }

  // Apply child_harm trigger filter to the_school scenario
  if (room.state.scenarioKey === 'the_school' && room.settings.triggers.includes('child_harm')) {
    scenario = {
      ...scenario,
      intro: [
        "A community college. You came for the supplies \u2014 canned food in the cafeteria, first aid in the nurse\u2019s office.",
        "But the doors locked behind you and the PA system keeps crackling with a voice that isn\u2019t human.",
        "The windows are painted black from the outside.",
        "Something is here with you. Between the classrooms. In the halls."
      ]
    };
  }

  // Apply religious_trauma trigger filter to the_church scenario
  if (room.state.scenarioKey === 'the_church' && room.settings.triggers.includes('religious_trauma')) {
    scenario = {
      ...scenario,
      name: "The Gallery",
      intro: [
        "The Whitfield Art Museum. The paintings held Them back for three days \u2014 something about the colors, the light captured in oil and canvas.",
        "But the frames are cracking. When the last painting falls, the dark comes in.",
        "The storage tunnels beneath might lead out \u2014 or deeper in.",
        "The curator says the paintings are special. The docent says it doesn\u2019t matter why they work, only that they\u2019re failing."
      ]
    };
    // Replace NPCs for the gallery version
    room.state.npcs = [
      { name: "Curator Ellis", desc: "obsessive, believes the art is alive", alive: true, trust: 1 },
      { name: "Guard Tanaka", desc: "quiet, knows the storage tunnels", alive: true, trust: 1 },
      { name: "Docent Marsh", desc: "built barricades from display cases, muscles and panic", alive: true, trust: 1 }
    ];
  }

  addNarration(room, scenario.name.toUpperCase(), 'scene-title');
  scenario.intro.forEach(line => addNarration(room, line));

  const npcStr = room.state.npcs.map(n => `${n.name}, ${n.desc}`).join('. ');
  addNarration(room, `NPCs with you: ${npcStr}.`);

  // List all player characters
  for (const p of room.players.values()) {
    if (p.character) {
      addNarration(room, `${p.character.name} \u2014 ${p.character.background}, driven by ${p.character.virtue}, haunted by ${p.character.vice}.`);
    }
  }

  addNarration(room, 'These things are true: The world is dark. And you are alive.', 'system');
  broadcastState(room);

  // Start first scene from the scene list
  const firstSceneName = room.state.sceneList[0];
  const firstFn = SCENE_FUNCTIONS[firstSceneName];
  setTimeout(() => firstFn(room), 3000);
}

function scene1(room) {
  room.state.scene = 1;
  addNarration(room, 'SCENE I \u2014 THE THRESHOLD', 'scene-title');

  const k = room.state.scenarioKey;
  if (k === 'the_hospital') {
    addNarration(room, 'The stairwell door is jammed. Beyond it, the second floor\u2014the only way down. Marcus presses his ear to the metal and shakes his head.');
    addNarration(room, '\u201CI hear them in there,\u201D he whispers. \u201CAt least two.\u201D');

    // Apply child_harm filter to Jenny's option
    const option3 = room.settings.triggers.includes('child_harm')
      ? 'Follow the young woman\u2019s idea\u2014climb through the air ducts.'
      : 'Follow Jenny\u2019s idea\u2014climb through the air ducts.';

    // Apply claustrophobia filter to air duct option
    const option3Final = room.settings.triggers.includes('claustrophobia')
      ? (room.settings.triggers.includes('child_harm')
        ? 'Follow the young woman\u2019s idea\u2014slip through the dark service corridors.'
        : 'Follow Jenny\u2019s idea\u2014slip through the dark service corridors.')
      : option3;

    startVote(room, 'What does the group do?', [
      'Force the door and move fast\u2014speed is survival.',
      'Use Dr. Rivas\u2019s distraction\u2014set a fire to draw Them away.',
      option3Final,
      'Search this floor for another way down.'
    ], c => resolveScene1(room, c));
  } else if (k === 'the_woods') {
    addNarration(room, 'The truck is thirty yards from the station door. Thirty yards of open ground under a sky with no stars.');
    addNarration(room, '\u201CEngine might need a minute to turn over,\u201D Hale says. \u201CShe\u2019s old.\u201D');
    startVote(room, 'What does the group do?', [
      'Sprint for the truck\u2014everyone moves now.',
      'Send Dev ahead to cover while you bring the group slowly.',
      'Circle around the back to approach from a different angle.',
      'Wait and watch. Study Their pattern before moving.'
    ], c => resolveScene1(room, c));
  } else if (k === 'the_bunker') {
    addNarration(room, 'The corridor to Level 2 stretches ahead, emergency lights dead. Your lantern cuts a small circle of gold in the black.');

    // Apply suffocation filter to Lin's dialogue
    narrateFiltered(room,
      '\u201CThe air recycler has maybe four hours,\u201D Lin says. \u201CWe move or we suffocate.\u201D',
      'suffocation',
      '\u201CThe air recycler has maybe four hours,\u201D Lin says. \u201CThe air is getting stale. We move now.\u201D',
      'dialogue'
    );

    // Apply claustrophobia filter to maintenance shaft option
    const option2 = room.settings.triggers.includes('claustrophobia')
      ? 'Use the maintenance shaft. Dark, but less exposed.'
      : 'Use the maintenance shaft. Tight, but less exposed.';

    startVote(room, 'What does the group do?', [
      'Take the main corridor. Stay together, stay alert.',
      option2,
      'Split up\u2014half through each route.',
      'Send Lin ahead to scout. She knows the layout.'
    ], c => resolveScene1(room, c));
  } else if (k === 'the_ship') {
    addNarration(room, 'The deck is slick with salt and something darker. Below, the hold groans like a living thing.');
    addNarration(room, 'First Mate Okoro stands at the hatch, hand on the wheel. \u201CWe go down, or we go over the side.\u201D');
    startVote(room, 'What does the group do?', [
      'Descend into the hold. Face what\u2019s down there.',
      'Launch the emergency raft. Not everyone fits.',
      'Search the upper decks for another way off.',
      'Wait until dawn. If dawn still comes.'
    ], c => resolveScene1(room, c));
  } else if (k === 'the_school') {
    addNarration(room, 'The hallway stretches in both directions. Lockers hang open like mouths. The PA crackles again.');
    addNarration(room, 'Sam points to a maintenance door. \u201CThere\u2019s a way through the basement. If it\u2019s still clear.\u201D');
    startVote(room, 'What does the group do?', [
      'Take the main hallway toward the cafeteria. Supplies first.',
      'Follow Sam through the basement passages.',
      'Head for the gym \u2014 the emergency exits might still work.',
      'Barricade in the library and plan your next move.'
    ], c => resolveScene1(room, c));
  } else if (k === 'the_subway') {
    addNarration(room, 'Another car goes dark. The sound of something dragging itself along the ceiling, car by car.');
    addNarration(room, 'Driver Alexei\u2019s voice crackles from the intercom: \u201CEmergency hatch is under your feet. Tunnels go both ways.\u201D');
    startVote(room, 'What does the group do?', [
      'Drop into the tunnels and head toward the next station.',
      'Move to the front car and try to restart the train.',
      'Barricade between cars and wait for rescue.',
      'Head backward, away from whatever is coming.'
    ], c => resolveScene1(room, c));
  } else if (k === 'the_church') {
    const isGallery = room.settings.triggers.includes('religious_trauma');
    if (isGallery) {
      addNarration(room, 'A crack splits across the largest painting \u2014 a landscape of golden fields. The light in the canvas flickers.');
      addNarration(room, 'Curator Ellis traces the crack with a trembling finger. \u201CWhen this one goes, we lose the east wing.\u201D');
    } else {
      addNarration(room, 'A crack splits the great rose window. Colored light scatters across the nave like dying stars.');
      addNarration(room, 'Father Brennan kneels. \u201CThe glass held. The glass always held. Until now.\u201D');
    }
    startVote(room, 'What does the group do?', [
      'Reinforce what\u2019s left. Buy time.',
      'Head into the catacombs now, before the light fails.',
      'Search for materials to create portable light sources.',
      'Try to board up from the outside \u2014 someone has to go out there.'
    ], c => resolveScene1(room, c));
  } else if (k === 'the_lighthouse') {
    addNarration(room, 'The generator coughs. The beam flickers. Outside, a collective inhale from the darkness \u2014 anticipation.');
    addNarration(room, 'Keeper Maren checks the fuel gauge and says nothing. Her silence is louder than any words.');
    startVote(room, 'What does the group do?', [
      'Search the outbuildings for fuel. Risk the dark.',
      'Ration the generator. Dim the beam to buy hours.',
      'Try Corporal Jin\u2019s radio. Call for extraction.',
      'Prepare to leave the lighthouse. Find another refuge.'
    ], c => resolveScene1(room, c));
  } else {
    // Generic fallback for random/unknown scenarios
    const npcs = livingNpcs(room);
    const npcName = npcs.length > 0 ? npcs[0].name : 'Someone';
    addNarration(room, 'The way forward narrows. Your lantern cuts a circle of gold in the black, and the black pushes back.');
    addNarration(room, `${npcName} gestures ahead. \u201CWe can\u2019t stay here. Whatever\u2019s behind us is getting closer.\u201D`);
    startVote(room, 'What does the group do?', [
      'Push forward quickly \u2014 speed is survival.',
      'Move carefully. Check every corner.',
      'Find an alternate route. There\u2019s always another way.',
      'Hold position. Study the threat before moving.'
    ], c => resolveScene1(room, c));
  }
}

function resolveScene1(room, c) {
  const descs = [
    'Push through quickly with no hesitation',
    'Execute the tactical plan carefully',
    'Navigate the alternate route',
    'Wait, observe, and find an opening'
  ];

  if (c === 0) {
    addNarration(room, 'No hesitation. The group chooses the direct path.');
    doAttempt(room, descs[0], 1, 0, success => {
      if (success) {
        addNarration(room, 'Adrenaline carries you. You move fast, and for now, fast is enough.');
        room.state.flags.scene1 = 'bold_success';
      } else {
        addNarration(room, 'Too fast. Too loud. They hear you.');
        room.state.flags.scene1 = 'bold_fail';
        if (loseCandle(room, 'Something crashes in the dark. A light shatters.', () => setTimeout(() => nextScene(room), 1500))) return;
      }
      setTimeout(() => nextScene(room), 1500);
    });
  } else if (c === 1) {
    addNarration(room, 'The careful approach. Military thinking in a world past military solutions.');
    doAttempt(room, descs[1], 1, 0, success => {
      if (success) {
        addNarration(room, 'The plan works. For now.');
        room.state.flags.scene1 = 'tactical_success';
      } else {
        const npc = livingNpcs(room)[0];
        if (npc) addNarration(room, `${npc.name} stumbles. There\u2019s a sound. A wrong sound.`);
        room.state.flags.scene1 = 'tactical_fail';
        if (loseCandle(room, 'In the confusion, a candle is knocked over and dies.', () => setTimeout(() => nextScene(room), 1500))) return;
      }
      setTimeout(() => nextScene(room), 1500);
    });
  } else if (c === 2) {
    addNarration(room, 'The side path. There might be a reason no one takes it.');
    doAttempt(room, descs[2], 1, 0, success => {
      if (success) {
        // Apply claustrophobia filter
        narrateFiltered(room,
          'Tight. Claustrophobic. But it works.',
          'claustrophobia',
          'Dark. Disorienting. But it works.');
        room.state.flags.scene1 = 'alt_success';
      } else {
        addNarration(room, 'You get turned around in the dark. Precious time lost.');
        room.state.flags.scene1 = 'alt_fail';
        if (loseCandle(room, 'A candle gutters and dies in a draft from nowhere.', () => setTimeout(() => nextScene(room), 1500))) return;
      }
      setTimeout(() => nextScene(room), 1500);
    });
  } else {
    addNarration(room, 'Patience. Observation. The luxury of those who still have time.');
    addNarration(room, 'You wait. And waiting costs.');
    room.state.flags.scene1 = 'cautious';
    if (loseCandle(room, 'A candle burns low and dies while you deliberate.', () => setTimeout(() => nextScene(room), 1500))) return;
    setTimeout(() => nextScene(room), 1500);
  }
}

function scene2(room) {
  room.state.scene = 2;
  addNarration(room, 'SCENE II \u2014 THE DESCENT', 'scene-title');
  addNarration(room, 'You\u2019ve made it past the first obstacle. But the dark has weight.');

  // Personal NPC moment — pick a random player for spotlight
  const playerIds = getPlayerOrder(room);
  const spotlightId = playerIds[Math.floor(Math.random() * playerIds.length)];
  const spotlightPlayer = room.players.get(spotlightId);
  const npc = livingNpcs(room)[0];

  if (npc && spotlightPlayer) {
    addNarration(room, `${npc.name} pulls ${spotlightPlayer.character?.name || spotlightPlayer.name} aside. Their voice is barely a breath.`);

    let confession;
    if (room.state.scenarioKey === 'the_hospital') {
      confession = `\u201CI sealed the ICU when it started. The patients were still alive.\u201D`;
    } else if (room.state.scenarioKey === 'the_woods') {
      confession = `\u201CI saw a car on the fire road. Doors open, engine running. The people inside were sitting perfectly still. Smiling.\u201D`;
    } else if (room.state.scenarioKey === 'the_bunker') {
      confession = `\u201CThere\u2019s a second exit. From the original blueprints. But it goes deeper first. Much deeper.\u201D`;
    } else if (room.state.scenarioKey === 'the_ship') {
      confession = `\u201CThe cargo manifest is wrong. What\u2019s in the hold isn\u2019t what we were told we were carrying.\u201D`;
    } else if (room.state.scenarioKey === 'the_school') {
      confession = `\u201CI locked the east wing doors myself. There were people on the other side. I could hear them.\u201D`;
    } else if (room.state.scenarioKey === 'the_subway') {
      confession = `\u201CThis isn\u2019t the first time the train has stopped here. I\u2019ve been on this line before. It always stops here.\u201D`;
    } else if (room.state.scenarioKey === 'the_church') {
      if (room.settings.triggers.includes('religious_trauma')) {
        confession = `\u201CThe oldest painting in the basement \u2014 I\u2019ve seen what\u2019s behind it. There\u2019s a door.\u201D`;
      } else {
        confession = `\u201CThe catacombs don\u2019t end. I went down once. The stairs just keep going.\u201D`;
      }
    } else if (room.state.scenarioKey === 'the_lighthouse') {
      confession = `\u201CThe last keeper didn\u2019t die. I found the logbook. The last entry says: \u2018I turned the light off on purpose.\u2019\u201D`;
    } else {
      confession = `\u201CI\u2019ve seen this before. Not here, but \u2026 somewhere. And I know how it ends.\u201D`;
    }
    addNarration(room, `${npc.name}: ${confession}`, 'dialogue');

    startTurnChoice(room, spotlightId, `${spotlightPlayer.character?.name || spotlightPlayer.name}, how do you respond?`, [
      `\u201CWe all have things we carry. I don\u2019t judge you.\u201D`,
      `\u201CWhy are you telling me this now?\u201D`,
      `\u201CThat doesn\u2019t matter anymore. Focus on surviving.\u201D`,
      `Say nothing. Just listen.`
    ], c => {
      if (c === 0) {
        npc.trust += 1;
        room.state.flags.npc_bond = npc.name;
        addNarration(room, `${npc.name} exhales. Something loosens in their shoulders.`);
      } else if (c === 1) {
        if (room.state.scenarioKey === 'the_bunker') {
          addNarration(room, `\u201CThe deeper exit was sealed for a reason. Something was found down there in the 60s.\u201D`, 'dialogue');
          room.state.flags.deep_knowledge = true;
        } else {
          addNarration(room, `${npc.name} tells you more. The details are worse than expected. But knowledge is power.`);
          room.state.flags.extra_info = true;
        }
      } else if (c === 2) {
        npc.trust -= 1;
        addNarration(room, `${npc.name}\u2019s face closes off. A wall goes up.`);
      } else {
        npc.trust += 1;
        addNarration(room, 'Sometimes silence is the kindest answer.');
      }
      setTimeout(() => scene2_encounter(room), 1500);
    });
  } else {
    setTimeout(() => scene2_encounter(room), 1500);
  }
}

function scene2_encounter(room) {
  addNarration(room, 'Then\u2014a sound. Wrong. Close. Something is in the space ahead.');

  startVote(room, 'The air changes. Thicker. Colder. What do you do?', [
    'Douse the light and go silent. Wait for it to pass.',
    'Keep the light up and move through. Show no fear.',
    'Find something to throw\u2014create a distraction.'
  ], c => {
    if (c === 0) {
      addNarration(room, 'Darkness. Total. You become part of it. You hear breathing that isn\u2019t yours.');
      doAttempt(room, 'Stay perfectly still and silent', 1, 0, success => {
        if (success) {
          addNarration(room, 'It passes. Whatever it was, it didn\u2019t find you. This time.');
        } else {
          addNarration(room, 'Someone whimpers. The breathing stops. Then moves toward the sound.');
          const npc2 = livingNpcs(room).length > 1 ? livingNpcs(room)[livingNpcs(room).length - 1] : null;
          if (npc2) {
            addNarration(room, `A scream\u2014cut short. ${npc2.name} is gone.`);
            npc2.alive = false;
          }
          if (loseCandle(room, 'In the chaos, a candle is crushed underfoot.', () => setTimeout(() => nextScene(room), 1500))) return;
        }
        setTimeout(() => nextScene(room), 1500);
      });
    } else if (c === 1) {
      addNarration(room, 'You hold the light like a weapon.');
      doAttempt(room, 'Press forward through the presence', 2, 0, success => {
        if (success) {
          addNarration(room, 'It recoils. The light hurts it.');
        } else {
          // Apply body_horror filter
          narrateFiltered(room,
            'In the flicker, you see it. Too many limbs. Too many mouths.',
            'body_horror',
            'In the flicker, you see it. A shape in the dark. Wrong. Unnatural.');
          if (loseCandle(room, 'A candle surrenders.', () => {
            if (loseCandle(room, 'And then another.', () => setTimeout(() => nextScene(room), 1500))) return;
          })) return;
        }
        setTimeout(() => nextScene(room), 1500);
      });
    } else {
      addNarration(room, 'You hurl something into the dark. The clatter echoes.');
      doAttempt(room, 'Misdirect the creature', 1, 0, success => {
        if (success) {
          addNarration(room, 'It works. You hear it move away, following the noise.');
        } else {
          addNarration(room, 'The sound draws more of Them. Wrong call.');
          if (loseCandle(room, 'The temperature drops. A flame dies.', () => setTimeout(() => nextScene(room), 1500))) return;
        }
        setTimeout(() => nextScene(room), 1500);
      });
    }
  });
}

function scene3(room) {
  room.state.scene = 3;
  room.state.dicePool = Math.max(2, room.state.dicePool - 1);
  addNarration(room, 'SCENE III \u2014 THE ENCOUNTER', 'scene-title');
  addNarration(room, 'You find a room. A pocket of almost-safety.');

  if (room.state.scenarioKey === 'the_hospital') {
    addNarration(room, 'A break room. On the wall, someone has written: \u2018THEY WERE PEOPLE ONCE.\u2019');
  } else if (room.state.scenarioKey === 'the_woods') {
    addNarration(room, 'An old hunter\u2019s blind. Tally marks scratched into the wall. Hundreds of them.');
  } else if (room.state.scenarioKey === 'the_bunker') {
    addNarration(room, 'A control room. One screen flickers\u2014something standing in a corridor below. Then the screen dies.');
  } else if (room.state.scenarioKey === 'the_ship') {
    addNarration(room, 'The captain\u2019s quarters. A logbook open on the desk. The last entry is just the word \u201CBELOW\u201D written over and over.');
  } else if (room.state.scenarioKey === 'the_school') {
    addNarration(room, 'The teacher\u2019s lounge. Coffee mugs still warm. On the whiteboard: \u201CDON\u2019T ANSWER THE PA.\u201D');
  } else if (room.state.scenarioKey === 'the_subway') {
    addNarration(room, 'An emergency alcove between tunnels. Someone was here before \u2014 scratched into the wall: \u201CTHEY REMEMBER THE ROUTE.\u201D');
  } else if (room.state.scenarioKey === 'the_church') {
    if (room.settings.triggers.includes('religious_trauma')) {
      addNarration(room, 'A back office. A journal left open: \u201CThe paintings aren\u2019t keeping Them out. They\u2019re keeping something in.\u201D');
    } else {
      addNarration(room, 'The vestry. Candle stubs everywhere. A journal left open: \u201CThe glass isn\u2019t keeping Them out. It\u2019s keeping something in.\u201D');
    }
  } else if (room.state.scenarioKey === 'the_lighthouse') {
    addNarration(room, 'The keeper\u2019s room at the top. Maps pinned to every wall, marked with X after X. The Xs are spreading closer to the lighthouse.');
  } else {
    addNarration(room, 'A room. Almost safe. On the wall, scratched in something dark: \u201CTHEY WERE HERE BEFORE US.\u201D');
  }

  // In short mode, skip individual vice moments and go straight to radio
  if (room.settings.gameLength === 'short') {
    setTimeout(() => scene3_radio(room), 1500);
    return;
  }

  // Each player faces their vice — rotate through spotlight
  const playerIds = getPlayerOrder(room);
  let pIdx = 0;

  function nextVice() {
    if (pIdx >= playerIds.length) {
      setTimeout(() => scene3_radio(room), 1000);
      return;
    }
    const pid = playerIds[pIdx];
    const player = room.players.get(pid);
    const char = player.character;
    if (!char) { pIdx++; nextVice(); return; }

    addNarration(room, `${char.name}\u2019s ${char.vice} rises to the surface.`);

    startTurnChoice(room, pid, `${char.name}, your ${char.vice} claws at you. What do you do?`, [
      `Acknowledge the ${char.vice}. Let it in, then let it pass.`,
      `Fight it down. You are more than this.`,
      `Let it fuel you. Use it as a weapon.`
    ], c => {
      if (c === 0) {
        addNarration(room, `${char.name} sits with the feeling. It doesn\u2019t consume them.`);
        player.hopeDice = Math.min(player.hopeDice + 1, 3);
        addNarration(room, `${char.name} gains a hope die.`, 'system');
      } else if (c === 1) {
        addNarration(room, `${char.name} clenches their jaw and pushes it down.`);
      } else {
        addNarration(room, `The ${char.vice} surges through ${char.name} like electricity. Dangerous. Powerful.`);
        room.state.flags.vice_embraced = true;
      }
      broadcastState(room);
      pIdx++;
      setTimeout(nextVice, 1000);
    });
  }

  setTimeout(nextVice, 1500);
}

function scene3_radio(room) {
  addNarration(room, 'The radio crackles. A voice emerges from static.');
  addNarration(room, '\u201C\u2026can anyone hear\u2026 the light\u2026 the light is not what you think it\u2026\u201D', 'dialogue');

  startVote(room, 'The radio speaks. What does the group do?', [
    'Respond. Someone is out there.',
    'Listen carefully. Don\u2019t transmit.',
    'Ignore it. Trust nothing.',
    'Smash the radio. It could be a trap.'
  ], c => {
    if (c === 0) {
      addNarration(room, 'The voice becomes a sound no human throat should make.');
      room.state.flags.radio_contact = true;
      if (loseCandle(room, 'A candle sputters and dies as if blown out by the sound.', () => setTimeout(() => nextScene(room), 1500))) return;
    } else if (c === 1) {
      addNarration(room, '\u201C\u2026They are not hunting, They are herding\u2026\u201D', 'dialogue');
      addNarration(room, 'The signal dies. But you learned something terrible.');
      room.state.flags.herding_knowledge = true;
    } else if (c === 2) {
      addNarration(room, 'You turn away. Trust is a luxury.');
    } else {
      addNarration(room, 'The radio breaks. The group stares.');
      livingNpcs(room).forEach(n => n.trust -= 1);
    }
    setTimeout(() => nextScene(room), 1500);
  });
}

function scene4(room) {
  room.state.scene = 4;
  room.state.dicePool = Math.max(2, room.state.dicePool - 1);
  addNarration(room, 'SCENE IV \u2014 THE BETRAYAL', 'scene-title');

  if (loseCandle(room, 'A candle burns to nothing. Just wax and memory.', () => scene4_content(room))) return;
}

function scene4_content(room) {
  const living = livingNpcs(room);
  if (living.length >= 2) {
    const betrayer = living.reduce((a, b) => a.trust < b.trust ? a : b);
    const other = living.find(n => n !== betrayer);

    addNarration(room, `${betrayer.name} grabs the lantern and backs away.`);
    addNarration(room, `\u201CI\u2019m sorry. But I\u2019m not dying here.\u201D`, 'dialogue');

    startVote(room, `${betrayer.name} is about to run. What does the group do?`, [
      `\u201CGive me the lantern. We survive together or not at all.\u201D`,
      `Let them go. You can\u2019t save everyone.`,
      `Tackle ${betrayer.name}. You need that light.`,
      `Appeal to their humanity. Find the person under the fear.`
    ], c => {
      if (c === 0) {
        doAttempt(room, `Convince ${betrayer.name} to stay`, 1, 0, success => {
          if (success) {
            addNarration(room, `${betrayer.name}\u2019s face crumbles. They hand back the lantern.`);
            betrayer.trust += 2;
          } else {
            addNarration(room, `${betrayer.name} runs. You hear footsteps, then screaming.`);
            betrayer.alive = false;
            if (loseCandle(room, 'The stolen lantern goes dark.', () => setTimeout(() => nextScene(room), 1500))) return;
          }
          setTimeout(() => nextScene(room), 1500);
        });
      } else if (c === 1) {
        addNarration(room, `You watch ${betrayer.name} go. You never hear the scream.`);
        betrayer.alive = false;
        if (loseCandle(room, 'One less light in the world.', () => setTimeout(() => nextScene(room), 1500))) return;
        setTimeout(() => nextScene(room), 1500);
      } else if (c === 2) {
        doAttempt(room, `Restrain ${betrayer.name}`, 1, 0, success => {
          if (success) {
            addNarration(room, 'You get the lantern back. But the look in their eyes\u2026');
            betrayer.trust = -2;
          } else {
            addNarration(room, `${betrayer.name} pushes past and runs.`);
            betrayer.alive = false;
            if (loseCandle(room, 'A flame lost in the scuffle.', () => setTimeout(() => nextScene(room), 1500))) return;
          }
          setTimeout(() => nextScene(room), 1500);
        });
      } else {
        const bonus = room.state.flags.npc_bond === betrayer.name ? 2 : 0;
        if (bonus) addNarration(room, 'The bond built earlier in the dark gives you an edge.');
        doAttempt(room, `Reach ${betrayer.name}\u2019s humanity`, 1, bonus, success => {
          if (success) {
            addNarration(room, `${betrayer.name} breaks. Tears in the candlelight. They stay.`);
            betrayer.trust += 3;
            room.state.flags.redeemed = betrayer.name;
          } else {
            addNarration(room, 'The fear is bigger than the person. They run.');
            betrayer.alive = false;
            if (loseCandle(room, 'Another flame consumed.', () => setTimeout(() => nextScene(room), 1500))) return;
          }
          setTimeout(() => nextScene(room), 1500);
        });
      }
    });
  } else {
    addNarration(room, 'The NPCs are gone. It\u2019s just you survivors now. The dark is more honest when you\u2019re alone in it.');
    setTimeout(() => nextScene(room), 2000);
  }
}

function scene5(room) {
  room.state.scene = 5;
  addNarration(room, 'SCENE V \u2014 THE DESPERATE HOUR', 'scene-title');

  if (loseCandle(room, 'Time devours another flame.', () => scene5_content(room))) return;
}

function scene5_content(room) {
  addNarration(room, 'You\u2019re close now. The exit. The goal.');

  if (room.state.scenarioKey === 'the_hospital') {
    addNarration(room, 'Three of Them stand in the lobby like monuments. Between you and the door.');
  } else if (room.state.scenarioKey === 'the_woods') {
    // Apply animal_harm filter
    narrateFiltered(room,
      'The truck is right there. But bones cover the ground between you and it. Animal bones. Hundreds of them. Arranged in a circle.',
      'animal_harm',
      'The truck is right there. But bones cover the ground between you and it. Bones cover the ground. Hundreds of them. Arranged in a circle.');
  } else if (room.state.scenarioKey === 'the_bunker') {
    addNarration(room, 'The stairs to Level 1. But the door is welded shut\u2014from the outside. Decades old.');
  } else if (room.state.scenarioKey === 'the_ship') {
    addNarration(room, 'The raft is on the deck. The water around the hull is black and moving \u2014 not waves, something else. Something waiting.');
  } else if (room.state.scenarioKey === 'the_school') {
    addNarration(room, 'The emergency exit. You can see the parking lot through the glass. But the door handle is ice cold and the glass is fogging from the outside.');
  } else if (room.state.scenarioKey === 'the_subway') {
    addNarration(room, 'A platform ahead \u2014 you can see the station lights. But the tunnel between you and it is full of Them, standing still like passengers waiting for a train.');
  } else if (room.state.scenarioKey === 'the_church') {
    if (room.settings.triggers.includes('religious_trauma')) {
      addNarration(room, 'The tunnel from the storage room surfaces near the street. But something massive and dark blocks the final passage.');
    } else {
      addNarration(room, 'The catacomb tunnel surfaces in a graveyard behind the cathedral. But something massive and dark blocks the final passage.');
    }
  } else if (room.state.scenarioKey === 'the_lighthouse') {
    addNarration(room, 'The generator is dead. The beam is gone. In the sudden dark, you can see Them on the rocks below \u2014 climbing.');
  } else {
    addNarration(room, 'The exit is right there. Close enough to taste the air beyond. But They stand between you and freedom, patient and still.');
  }

  const choices = room.state.flags.herding_knowledge
    ? ['Change the plan. Go a different way.', 'Spring the trap on your terms.', 'Walk into their design with eyes open.']
    : ['Find a way around.', 'Go through. Fast and violent.', 'Sacrifice something to gain passage.'];

  startVote(room, 'The final obstacle. How does the group proceed?', choices, c => {
    if (c === 0) {
      doAttempt(room, 'Find another way through', 2, 0, success => {
        if (success) {
          addNarration(room, 'A gap. A crack. A forgotten door. You squeeze through.');
          room.state.flags.alternate_exit = true;
        } else {
          addNarration(room, 'Dead end after dead end.');
          if (loseCandle(room, 'Panic eats light.', () => {
            if (loseCandle(room, 'Despair eats more.', () => setTimeout(() => nextScene(room), 1500))) return;
          })) return;
        }
        setTimeout(() => nextScene(room), 1500);
      });
    } else if (c === 1) {
      addNarration(room, 'All or nothing. The charge.');
      let bonus = room.state.flags.vice_embraced ? 1 : 0;
      doAttempt(room, 'Break through by force of will', 2, bonus, success => {
        if (success) {
          addNarration(room, 'You crash through. The dark collapses behind you. But you\u2019re through.');
        } else {
          const living = livingNpcs(room);
          if (living.length > 0) {
            const sacrifice = living[living.length - 1];
            addNarration(room, `${sacrifice.name} throws themselves at the shadow. \u201CGO!\u201D`);
            sacrifice.alive = false;
          }
          if (loseCandle(room, 'Light is consumed.', () => setTimeout(() => nextScene(room), 1500))) return;
        }
        setTimeout(() => nextScene(room), 1500);
      });
    } else {
      addNarration(room, 'Sacrifice. The currency of the dark.');
      const living = livingNpcs(room);
      const opts = ['Hurl the lantern as a burning distraction'];
      if (living.length > 0) opts.push(`${living[0].name} draws Them off`);

      // Apply gore and self_harm filter to blood sacrifice option
      const hasGore = room.settings.triggers.includes('gore');
      const hasSelfHarm = room.settings.triggers.includes('self_harm');
      if (hasGore || hasSelfHarm) {
        opts.push('Your scent\u2014They are drawn to it');
      } else {
        opts.push('Your own blood\u2014They are drawn to it');
      }

      startVote(room, 'What do you sacrifice?', opts, s => {
        if (s === 0) {
          addNarration(room, 'The lantern arcs, flame trailing. They turn. All of Them.');
          if (loseCandle(room, 'The lantern shatters.', () => {
            addNarration(room, 'But you\u2019re past them.');
            setTimeout(() => nextScene(room), 1500);
          })) return;
        } else if (s === 1 && living.length > 0) {
          const helper = living[0];
          addNarration(room, `${helper.name}: \u201CGo. Remember me.\u201D`);
          helper.alive = false;
          if (loseCandle(room, 'Another light with a name goes out.', () => setTimeout(() => nextScene(room), 1500))) return;
        } else {
          // Apply gore and self_harm filter to blood sacrifice narration
          if (hasGore || hasSelfHarm) {
            addNarration(room, 'You leave a trail to draw them away.');
          } else {
            addNarration(room, 'Blood on the ground. They descend on it. You move.');
          }
          room.state.dicePool = Math.max(1, room.state.dicePool - 1);
        }
        setTimeout(() => nextScene(room), 1500);
      });
    }
  });
}

function scene6(room) {
  room.state.scene = 6;
  addNarration(room, 'SCENE VI \u2014 THE RECKONING', 'scene-title');

  // Determine burn-down target based on game length
  const burnTarget = room.settings.gameLength === 'short' ? 2 : 3;

  function burnDown() {
    if (room.state.candles > burnTarget) {
      if (!loseCandle(room, 'The flames are dying. Faster now.', () => burnDown())) {}
    } else {
      scene6_content(room);
    }
  }
  burnDown();
}

function scene6_content(room) {
  addNarration(room, 'There is no safe place. The dark is everywhere and it is forever.');
  addNarration(room, 'The only question: what do you do with your last light?');

  // Each player gets their moment of truth
  const playerIds = getPlayerOrder(room);
  let pIdx = 0;

  function nextMoment() {
    if (pIdx >= playerIds.length) {
      // Final candle burn
      function burnFinal() {
        if (room.state.candles > 0) {
          if (!loseCandle(room, '...', () => setTimeout(burnFinal, 1000))) {}
        }
      }
      setTimeout(burnFinal, 2000);
      return;
    }

    const pid = playerIds[pIdx];
    const player = room.players.get(pid);
    const char = player.character;
    if (!char) { pIdx++; nextMoment(); return; }

    addNarration(room, `${char.name} said: \u201C${char.moment}\u201D`, 'dialogue');

    startTurnChoice(room, pid, `${char.name}, this is your moment. What do you do?`, [
      'Fulfill your moment of truth, no matter the cost.',
      'Give your last light to others.',
      'Rage. Burn everything in one blinding instant.'
    ], c => {
      if (c === 0) {
        addNarration(room, `\u201C${char.moment}\u201D \u2014 ${char.name} says it aloud. It becomes real.`);
        doAttempt(room, `${char.name} reaches for their moment of truth`, 2, 1, success => {
          if (success) {
            addNarration(room, `${char.name} does it. Against everything. Against the dark itself.`);
          } else {
            addNarration(room, `${char.name} tried. That has to count for something.`);
          }
          pIdx++;
          setTimeout(nextMoment, 1500);
        });
      } else if (c === 1) {
        addNarration(room, `${char.name} presses their last light into another\u2019s hands. \u201CRun.\u201D`);
        pIdx++;
        setTimeout(nextMoment, 1500);
      } else {
        addNarration(room, `${char.name} screams and the scream becomes light. For one second, the darkness flinches.`);
        pIdx++;
        setTimeout(nextMoment, 1500);
      }
    });
  }

  setTimeout(nextMoment, 2000);
}

function theEnd(room) {
  room.state.phase = 'ended';
  room.state.darkened = true;

  io.to(room.code).emit('the_end_begins');

  setTimeout(() => addNarration(room, 'The last candle goes out.'), 1000);
  setTimeout(() => addNarration(room, 'The darkness is total. Absolute. Alive.'), 3000);
  setTimeout(() => addNarration(room, 'You feel Them now. Not as fear. As certainty.'), 5000);

  setTimeout(() => {
    for (const p of room.players.values()) {
      if (p.character) {
        addNarration(room, `${p.character.name} said: \u201C${p.character.moment}\u201D`, 'dialogue');
      }
    }
  }, 7000);

  setTimeout(() => {
    startVote(room, 'How do you face the end?', [
      'Stand tall and face the dark, unafraid.',
      'Reach for the person beside you and hold on.',
      'Scream defiance into the nothing.',
      'Close your eyes and remember the light.'
    ], c => {
      const endings = [
        'They stood in the dark, and did not flinch. For one moment, the darkness hesitated.',
        'They reached out, and felt hands reach back. They were not alone. That had to be enough.',
        'Their voices echoed through the black. Swallowed, of course. But heard first.',
        'Behind closed eyes, there was still light. Memory of sun on water. Warmth on skin.'
      ];
      addNarration(room, endings[c]);

      setTimeout(() => {
        addNarration(room, 'These things are true:', 'system');
        addNarration(room, 'The world is dark.', 'system');
        for (const p of room.players.values()) {
          if (p.character) addNarration(room, `${p.character.name} is dead.`, 'system');
        }
        const survivors = livingNpcs(room);
        if (survivors.length > 0) {
          addNarration(room, `But perhaps ${survivors.map(n => n.name).join(', ')} lived a little longer.`);
        }
        addNarration(room, 'And for a while, there were candles.', 'system');
        addNarration(room, 'G A M E   O V E R', 'system');

        io.to(room.code).emit('game_over');
      }, 3000);
    });
  }, 9000);
}

// ===== SOCKET EVENTS =====
io.on('connection', (socket) => {
  let currentRoom = null;

  socket.on('create_room', ({ playerName }) => {
    const room = createRoom(socket.id, playerName);
    addPlayer(room, socket.id, playerName);
    socket.join(room.code);
    currentRoom = room.code;
    socket.emit('room_created', { code: room.code, triggerList: TRIGGER_LIST });
    broadcastState(room);
  });

  socket.on('join_room', ({ code, playerName }) => {
    const room = rooms.get(code?.toUpperCase());
    if (!room) {
      socket.emit('error_msg', { message: 'Room not found.' });
      return;
    }
    if (room.state.phase !== 'lobby' && room.state.phase !== 'character_creation') {
      socket.emit('error_msg', { message: 'Game already in progress.' });
      return;
    }
    if (room.players.size >= 6) {
      socket.emit('error_msg', { message: 'Room is full (max 6 players).' });
      return;
    }
    addPlayer(room, socket.id, playerName);
    socket.join(room.code);
    currentRoom = room.code;
    socket.emit('room_joined', { code: room.code, triggerList: TRIGGER_LIST });
    io.to(room.code).emit('player_joined', { name: playerName });
    broadcastState(room);
  });

  socket.on('update_settings', ({ decisionMode, gameLength, triggers }) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room || socket.id !== room.hostId) return;
    if (room.state.phase !== 'lobby' && room.state.phase !== 'character_creation') return;

    if (decisionMode && ['majority', 'consensus', 'turns'].includes(decisionMode)) {
      room.settings.decisionMode = decisionMode;
    }
    if (gameLength && ['short', 'medium', 'long'].includes(gameLength)) {
      room.settings.gameLength = gameLength;
    }
    if (Array.isArray(triggers)) {
      const validIds = TRIGGER_LIST.map(t => t.id);
      room.settings.triggers = triggers.filter(t => validIds.includes(t));
    }
    broadcastState(room);
  });

  socket.on('select_scenario', ({ scenarioKey }) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room || socket.id !== room.hostId) return;
    if (!SCENARIOS[scenarioKey]) return;
    room.state.scenarioKey = scenarioKey;
    room.state.scenario = SCENARIOS[scenarioKey];
    broadcastState(room);
  });

  socket.on('get_scenarios', () => {
    socket.emit('scenario_list', getScenarioList());
  });

  socket.on('start_character_creation', () => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room || socket.id !== room.hostId) return;
    if (!room.state.scenarioKey) return;
    room.state.phase = 'character_creation';
    io.to(room.code).emit('phase_change', { phase: 'character_creation' });
    broadcastState(room);
  });

  socket.on('submit_character', (charData) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;
    player.character = charData;
    player.ready = true;
    broadcastState(room);

    // Check if all players ready
    const allReady = Array.from(room.players.values()).every(p => p.ready);
    if (allReady) {
      beginStory(room);
    }
  });

  socket.on('vote', ({ choiceId, choice }) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    if (choiceId !== room.state.currentChoiceId) return;

    // For turn choices, only the active player can vote
    if (room.state.activePlayerId && socket.id !== room.state.activePlayerId) return;

    room.state.votes.set(socket.id, choice);

    // Broadcast vote count
    io.to(room.code).emit('vote_update', {
      count: room.state.votes.size,
      total: room.state.activePlayerId ? 1 : room.players.size,
    });

    const needed = room.state.activePlayerId ? 1 : room.players.size;
    if (room.state.votes.size >= needed) {
      resolveVote(room);
    }
  });

  socket.on('disconnect', () => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (player) player.connected = false;
    broadcastState(room);

    // Clean up empty rooms after 5 min
    const allDisconnected = Array.from(room.players.values()).every(p => !p.connected);
    if (allDisconnected) {
      setTimeout(() => {
        const r = rooms.get(currentRoom);
        if (r && Array.from(r.players.values()).every(p => !p.connected)) {
          rooms.delete(currentRoom);
        }
      }, 300000);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n  Ten Candles server running at http://localhost:${PORT}\n`);
  console.log(`  Share your IP/URL with friends to play together.\n`);
});

// Export scenario list for client use
module.exports = { TRIGGER_LIST, SCENARIOS, getScenarioList };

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
      darknessDice: 4,
      sceneList: [],
      sceneIndex: 0,
      truths: [],
      lastActorId: null,
      candleLostThisScene: false,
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
    pocketItems: '',
    alive: true,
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
    pocketItems: p.pocketItems || '',
    alive: p.alive !== false,
    isHost: p.id === room.hostId,
  }));
}

function broadcastState(room) {
  const players = getPlayersArray(room);
  // Compute darkness dice
  room.state.darknessDice = Math.max(0, 10 - room.state.dicePool);
  io.to(room.code).emit('room_state', {
    code: room.code,
    players,
    settings: { ...room.settings },
    state: {
      ...room.state,
      votes: Object.fromEntries(room.state.votes),
      voteCount: room.state.votes.size,
      totalPlayers: room.players.size,
      darknessDice: room.state.darknessDice,
      npcs: (room.state.npcs || []).map(n => ({
        name: n.name,
        desc: n.desc,
        alive: n.alive,
        items: n.items || '',
      })),
    },
  });
}

// ===== SCENARIO DATA =====
const SCENARIOS = {
  the_hospital: {
    name: "The Last Ward",
    intro: [
      "St. Albans Hospital. Three floors of concrete and flickering emergency lights. The kind of building that was never meant to be beautiful\u2014just functional, just strong enough to hold the sick and the dying. Now it holds something else.",
      "It started three days ago. The sky went dark at noon\u2014not clouds, not an eclipse, but a darkness that fell like a curtain and never rose. Radio stations dissolved into static. The last broadcast was a woman\u2019s voice saying \u201Cdon\u2019t go outside\u201D before the signal became inhuman.",
      "The backup generator has maybe six hours left. You can hear it humming two floors below\u2014a mechanical heartbeat counting down to silence. When it dies, the magnetic locks release. When the doors open, They come up.",
      "You and a handful of survivors are barricaded on the third floor. The psych ward\u2014padded rooms and reinforced doors designed to keep people in. Now they keep things out.",
      "The ground floor is overrun. You can hear Them\u2014that wet scraping sound, like meat dragged across linoleum. They circle the lobby like sharks. Sometimes they stop. Sometimes they look up.",
      "Patient files scatter the floor. The vending machines are smashed open\u2014candy bars rationed now. The water runs but tastes of copper and something wrong.",
      "The stairwell to the second floor is your only way down. The elevators are death traps\u2014one stuck between floors, a rectangle of perfect darkness that breathes cold air.",
      "Someone on the radio said there\u2019s an evacuation point at the harbor, twelve blocks north. Twelve blocks of pure darkness. You don\u2019t know if it\u2019s real. But staying here is dying slowly."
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
      "Blackpine National Forest. Sixty thousand acres of old-growth pine. The ranger station sits at the end of a fire road\u2014thick walls, small windows, built by people who understood the forest is not your friend.",
      "Three days ago, the sun went out. The last radio transmission was a ranger two valleys over, saying the trees were moving. Then static. Then a sound like wood splintering that went on for a very long time.",
      "Last night, something tore the door off Cabin 4. Not broke\u2014tore. The hinges ripped clean. Whatever did it left no tracks.",
      "Supplies are running low. The well water has gone dark. The animals are gone\u2014no birds, no insects. The forest has been emptied of everything that knows how to run.",
      "There\u2019s a fire road to the highway, maybe three miles. A truck with half a tank sits in the lot. Half a tank might reach the nearest town. If the town still exists.",
      "The tree line is too close. The shadows between trunks are darker than any shadow has a right to be. At night you can hear Them\u2014a rustling from everywhere at once, as if the forest itself is rearranging.",
      "You can\u2019t stay. The walls aren\u2019t thick enough, and every night the sounds get closer. Three miles of fire road through a forest that no longer belongs to anything human."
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
      "Federal Continuity Facility 7. A Cold War bunker three hundred feet underground\u2014six-foot concrete walls, independent air supply. It was never meant to be opened again.",
      "Seventeen of you made it through the blast doors before they sealed. The lights started dying on day three\u2014not burning out, dying. Level 4 went first. Then Level 3.",
      "The air recycler is failing. CO2 levels climbing. Every breath feels like drinking through a narrowing straw. The food ran out yesterday.",
      "Something got in. Every entrance was designed to withstand a nuclear strike. But you can hear it breathing in the walls\u2014a low rhythmic pulse you feel in your fillings.",
      "Some went to Level 3 to check the generators. They didn\u2019t come back. Their flashlights were found at the stairwell door, still on, pointed at the wall.",
      "The way out is up\u2014three levels of corridors, two blast doors, one emergency ladder to the surface. You cannot stay. The air will kill you before whatever is in the walls does."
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
      "The MV Carrion. Three hundred meters of rusted steel, adrift in a black ocean. She was carrying grain across the Atlantic when the sky went dark\u2014a thousand miles from any coast.",
      "The engines stopped two days ago. The fuel is there, the mechanics are sound. The engines simply will not turn, as if the ship has decided it is finished moving.",
      "The radio is static. The operator locked the radio room after the static started answering back\u2014not words, a sound no radio should make.",
      "The crew has been disappearing. Twenty-two when the dark came. Fifteen by the second night. No bodies. Bunks found empty, still warm.",
      "The lower decks are flooding\u2014not from a breach. The water rises through sealed hatches. Something moves in it.",
      "The ocean is black and impossibly still. The ship drifts in slow circles like a leaf in a drain.",
      "The lifeboats are on the main deck, four levels up. You can hear things up there. Footsteps too heavy to be human. The water rises an inch every hour."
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
      "Westfield High School. Built in the optimistic sixties, full of trophy cases and fading photographs. When the dark came, it became a shelter. The gymnasium filled with families. For two days it almost worked.",
      "Then the power died and the magnetic locks engaged. Every exterior door sealed. The override panel is in the dark main office.",
      "The gymnasium is half-empty. Families simply gone\u2014bedrolls abandoned, no sign of where they went. The remaining huddle together, flashlights pointing outward.",
      "Something is in the hallways. The PA crackles at random. Between the words, lockers opening and closing, one by one, getting closer.",
      "The cafeteria has food but it\u2019s past the west corridor where the sounds are loudest.",
      "The janitor says there\u2019s a way out through the old boiler room in the basement. A maintenance tunnel to the storm drains, surfacing three blocks east.",
      "The basement stairs are behind the auditorium. The auditorium has been dark since day one. The temperature around its doors is ten degrees colder than anywhere else. The boiler room is your only way out."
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
      "The 2:15 AM express on the Red Line. You boarded at Central Station along with a handful of other late-night travelers\u2014shift workers, insomniacs, the lonely and the lost. The kind of people who ride trains when the rest of the world is sleeping. The doors closed. The train moved. And then the world ended.",
      "It happened between stations. One moment the tunnel lights were strobing past the windows in their familiar rhythm. The next\u2014nothing. The train lurched, brakes screaming, and stopped. The overhead lights died. The emergency strips flickered on, painting everything in a thin blue glow that made the other passengers look like ghosts.",
      "The driver\u2019s cabin is empty. Not just unmanned\u2014empty. The seat is warm. The coffee in the holder is still steaming. But the driver is gone, and the door to the cabin was locked from the inside. The intercom repeats one word on a loop, the driver\u2019s last broadcast: \u2018Stay.\u2019 Over and over. \u2018Stay. Stay. Stay.\u2019 The voice sounds less human each time.",
      "There are eight cars. You\u2019re in the fourth. The doors between cars are manual\u2014heavy metal handles that take both hands to pull. Through the scratched glass of the rear door, you can see into Car 5. The lights are out. Through the window of Car 5, you can see into Car 6. Something is in Car 6. You can\u2019t make out what it is, but it\u2019s moving. Slowly. Methodically. Car by car, it\u2019s coming forward.",
      "The passengers in your car number seven. Some are sleeping\u2014or were sleeping before the stop. Others are awake, phones dead, staring at the windows that show nothing but their own reflections and the black tunnel wall inches beyond the glass. No one is talking. The silence is so total you can hear the electrical hum of the third rail beneath the floor.",
      "The third rail is still live. The power is on, but the train won\u2019t move and the lights won\u2019t work. Driver Alexei\u2019s last words over the intercom echo in your mind\u2014everything reads normal. The system is functional. The train is simply refusing to go, like a horse that smells something wrong ahead.",
      "Through the windows you can see the tunnel walls\u2014grimy tile, old advertisements for shows that closed years ago, decades of soot and grime. And something else. Writing on the walls that wasn\u2019t there before. Not graffiti\u2014it\u2019s too precise, too deliberate. Letters carved into the tile: THEY WERE HERE BEFORE THE TRAINS.",
      "The emergency exit is on the roof of each car\u2014a hatch that opens onto the tunnel. The next station is half a mile ahead. Half a mile of subway tunnel, three feet of clearance on either side of the train, the third rail humming with enough electricity to kill you instantly if you step wrong. Half a mile of absolute, unbroken dark.",
      "Nurse Priya has been tending to the injured since the stop. Old Man Harlan sits perfectly still, head tilted\u2014blind, but listening. He says he can hear Them. In the walls. In the dark between the cars. Tapping.",
      "You can hear it now. From Car 5. The sound of the connecting door being tested. A slow, deliberate pressure on the handle, as if whatever is on the other side is learning how doors work. You have minutes. Maybe less."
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
      "St. Lazarus Cathedral. Built in 1847 on the bones of an older church, which was built on the foundation of something older still. The stonework goes down further than the architects intended, deeper than the city records explain. The vaulted ceiling rises sixty feet above the nave, and in the candlelight the painted angels on the ceiling seem to breathe.",
      "When the dark came, people fled to the cathedral. Something about the stained glass\u2014the colored light it cast\u2014held Them back. Red, blue, gold, green\u2014the light fell in patterns across the stone floor, and wherever the colored light touched, the darkness would not enter. For three days, St. Lazarus was a fortress of glass and faith.",
      "But now the glass is cracking. You can hear it in the silence between prayers\u2014tiny fractures spreading through the lead frames like whispers, like the glass itself is being pulled apart from both sides. Each crack lets in a sliver of something darker than night. The colored light patterns on the floor are shrinking, the safe zones contracting hour by hour.",
      "The congregation has dwindled. Sixty people on the first day. Forty on the second. Now a handful remain. The rest left\u2014through the front doors, into the dark, without explanation, without farewell. They stood up, one by one, and walked out as if answering a call only they could hear. No one tried to stop them after the first few. The ones who tried to stop them didn\u2019t come back either.",
      "Father Brennan stopped speaking two days ago. The priest who gave sermons that could make hardened men weep, who could quote scripture from memory for hours, has gone silent. He sits in the front pew, staring at the rose window above the altar. His lips move but no sound comes out. His eyes track the cracks as they spread.",
      "The cathedral is vast and cold. Stone absorbs the chill and holds it. Your breath fogs in the candlelight. The pews stretch in rows like ribs, and the aisle between them feels like the throat of something enormous. The organ pipes rise in silver columns along the back wall, and sometimes they hum without wind\u2014a low, sustained note that you feel in your sternum.",
      "Candles are everywhere. Hundreds of them, lit by the congregation over the past three days\u2014votive candles, altar candles, taper candles raided from the sacristy. They line the aisles, crowd the altar, cluster in the alcoves beneath the saints. The wax pools and drips and hardens into strange formations. The flames lean, all of them, toward the rose window, as if drawn by what waits beyond the glass.",
      "The catacombs beneath the cathedral are the only way out. Sister Ana has the keys\u2014a ring of iron keys so old they look like they belong in a museum. The catacombs connect to tunnels that predate the church, that predate the city, that run beneath the streets to a surface exit three blocks east. No one knows what\u2019s down there. The church records mention the tunnels exactly once, in a margin note from 1903: \u2018Sealed. Do not reopen.\u2019",
      "The holy water in the font has gone black. Not muddy, not stagnant\u2014black, like ink, like the water has absorbed something from the air. Deacon Wells tested it: it\u2019s still water. It\u2019s just that whatever made it holy has left.",
      "A crack runs through the center of the rose window now. When the wind blows, the glass flexes and you can hear it\u2014a sound like ice breaking on a frozen lake. When that window falls, the colored light dies. When the light dies, They come in. You have hours. Maybe less."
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
      "Ashmore Point Lighthouse. A hundred and forty feet of whitewashed stone perched on a cliff above the North Atlantic, built in 1891 by engineers who believed that human light could tame the darkness of the sea. For a hundred and thirty years, they were right.",
      "When the dark came, the lighthouse was already lit. Keeper Maren had the lamp running\u2014a modern halogen replacement for the original Fresnel lens, bright enough to be seen twenty miles out to sea. That circle of light became the only safe ground for miles. The dark stopped at its edge like a tide meeting a seawall.",
      "Survivors came. Scrambling up the cliff path in ones and twos, drawn to the only light left in a lightless world. Fishermen, tourists, a soldier with an injured leg. Twenty-three people crowded into a lighthouse built for three.",
      "That was five days ago. The fuel is almost gone. Keeper Maren measures it obsessively\u2014a dipstick into the tank every hour, marking the level on the wall with a pencil. The marks are getting closer together. The lamp drinks fuel faster now, as if the darkness is thicker, as if it takes more light to hold back what was always there.",
      "When the lamp dies, so does the circle. The safe zone around the base\u2014a ring of light maybe two hundred feet in diameter\u2014will contract and vanish. And They are waiting for exactly that.",
      "They gather at the edge of the light every night. More each time. You can\u2019t see Them clearly\u2014They exist in the space between light and dark, in the blur at the boundary where your eyes can\u2019t quite focus. But you can count the shapes. Seven the first night. Fourteen the second. Last night, you stopped counting at forty.",
      "Zara arrived yesterday and won\u2019t say what she saw on the way here. The ocean has changed. The tides don\u2019t follow the moon anymore\u2014they follow something else, something deeper. The water rises when it shouldn\u2019t and falls when it shouldn\u2019t and sometimes it stands perfectly still, mirror-flat, reflecting a sky that has no stars. Things surface at night. Things too large to be whales and too deliberate to be currents.",
      "A boat is visible on the rocks below\u2014a fishing trawler, run aground during the first night. The hull is breached on the port side but the damage might be above the waterline. If it floats, it has fuel. If it has fuel, it could reach the mainland. If the mainland still exists.",
      "The path down the cliff is exposed. Two hundred steps carved into the rock face, with a rusted chain railing and a drop of eighty feet to the surf below. The path is outside the light circle for most of its length. You would be in the dark for four, maybe five minutes. Long enough.",
      "The lamp flickers as if it knows. Keeper Maren talks to it\u2014soothes it, encourages it, promises it more fuel that doesn\u2019t exist. Corporal Jin\u2019s radio crackles with static that almost sounds like voices. The old keeper has been here longer than anyone alive, and she says the lighthouse has a soul. Right now, that soul is dying. And when it goes, so does the last bright place on earth."
    ],
    npcs: [
      { name: "Keeper Maren", desc: "elderly, knows the light is failing", alive: true, trust: 1 },
      { name: "Zara", desc: "arrived yesterday, won\u2019t say what she saw", alive: true, trust: 1 },
      { name: "Corporal Jin", desc: "military, injured leg, has a radio that might still work", alive: true, trust: 1 }
    ]
  }
};

// ===== ATMOSPHERIC SETTING LINES =====
function getAtmosphereLines(scenarioKey) {
  const atmosphereMap = {
    the_hospital: [
      'The fluorescent lights flicker overhead, casting everything in a sickly yellow pallor.',
      'The smell of antiseptic can\'t quite mask something else\u2014something copper-sweet and wrong.',
      'Every few seconds, a sound echoes from below. Rhythmic. Deliberate.',
      'The elevator doors at the end of the hall stand open. The shaft beyond is pure black.'
    ],
    the_woods: [
      'The canopy above is so thick that even before the dark came, this place never saw full sunlight.',
      'Pine needles crunch underfoot. Every step sounds impossibly loud.',
      'Something has been marking the trees. Long vertical scratches, too high up for any animal you know.',
      'The wind dies. In the stillness, you can hear the forest breathing.'
    ],
    the_bunker: [
      'The concrete walls sweat with condensation. The air tastes recycled, stale, borrowed.',
      'Somewhere behind the walls, pipes groan like something trying to speak.',
      'The emergency strip lighting paints everything in a dim red that makes it hard to tell shadow from substance.',
      'A door at the end of the corridor hangs ajar. You closed it an hour ago.'
    ],
    the_ship: [
      'The deck tilts and groans. Metal on metal, like the ship is trying to pull itself apart.',
      'Salt spray stings your face. The ocean beyond the railing is a void\u2014no moon, no stars, no horizon.',
      'Something bumps against the hull from below. Slow. Testing.',
      'The navigation instruments spin uselessly. Wherever you are, the maps don\'t agree.'
    ],
    the_school: [
      'Crayon drawings line the hallways. In the dim light, the stick figures seem to watch you pass.',
      'A clock on the wall ticks backward. You try not to think about what that means.',
      'The PA system crackles with static at irregular intervals. Sometimes you think you hear words.',
      'Locker doors hang open like mouths. The darkness inside each one is absolute.'
    ],
    the_subway: [
      'The tunnel stretches in both directions, identical, endless, swallowed by dark.',
      'Water drips from the ceiling in a rhythm that almost sounds intentional.',
      'The third rail still hums. The power is on, but the lights are not. That should be impossible.',
      'Graffiti on the tunnel wall reads: THEY WERE HERE BEFORE THE TRAINS.'
    ],
    the_church: [
      'Candlelight plays across the vaulted ceiling, making the painted saints seem to move.',
      'The pipe organ groans softly, though no one sits at the keys.',
      'Cracks spider across the stained glass. Each one lets in a sliver of something darker than night.',
      'The holy water in the font has gone still and black as ink.'
    ],
    the_lighthouse: [
      'The beam sweeps the dark in slow circles. Each rotation reveals less than the last.',
      'Salt has crusted on every surface. The walls weep with moisture.',
      'From the gallery, you can see the shoreline\u2014or where it used to be. The water has risen.',
      'The foghorn sounds on its own. The note it plays is wrong. Discordant. Hungry.'
    ]
  };
  const fallback = [
    'The air feels heavy. Charged. Like the moment before a storm that never breaks.',
    'Shadows pool in the corners, deeper than they should be. You avoid looking at them directly.',
    'Someone\u2019s breath catches. No one speaks. The silence fills the space between heartbeats.'
  ];
  return atmosphereMap[scenarioKey] || fallback;
}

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

// ===== SCENE CONTINUATION SYSTEM =====
// When a dice roll succeeds, the scene continues with more encounters
// Only a failed roll (loseCandle) advances to the next scene
function continueCurrentScene(room) {
  if (!room._sceneEncounterIdx) room._sceneEncounterIdx = 0;
  room._sceneEncounterIdx++;
  const k = room.settings.scenario || 'the_bunker';
  const living = livingNpcs(room);
  const idx = (room._sceneEncounterIdx - 1) % 5;

  const narration = getServerEncounterNarration(k, idx, living);
  narration.forEach(line => addNarration(room, line));

  // Weave in a truth reference if available
  if (room.state.truths.length > 0 && Math.random() < 0.5) {
    const t = room.state.truths[Math.floor(Math.random() * room.state.truths.length)];
    const truthLines = [
      `The truth spoken earlier echoes: \u201C${t.text}\u201D It anchors you in the dark.`,
      `A voice in the back of your mind: \u201C${t.text}\u201D True then. True now.`,
      `\u201C${t.text}\u201D \u2014 the words surface unbidden, heavier than when they were first spoken.`,
    ];
    addNarration(room, truthLines[Math.floor(Math.random() * truthLines.length)]);
  }

  const encounter = getServerEncounterContent(idx, living);
  // Randomize: pick 4-5 choices from the pool, shuffle order
  const allChoices = encounter.choices.slice();
  const allActions = encounter.actions.slice();
  const numToShow = Math.min(allChoices.length, 4 + Math.floor(Math.random() * 2));
  const indices = allChoices.map((_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const picked = indices.slice(0, numToShow);
  const shuffledChoices = picked.map(i => allChoices[i]);
  const shuffledActions = picked.map(i => allActions[i]);

  startVote(room, 'What do you do?', shuffledChoices, (c) => {
    addNarration(room, shuffledActions[c] || shuffledActions[0]);
    doAttempt(room, shuffledChoices[c], 1, 0, (success) => {
      if (success) {
        addNarration(room, encounter.success[c % encounter.success.length]);
        continueCurrentScene(room);
      } else {
        addNarration(room, encounter.fail[c % encounter.fail.length]);
        loseCandle(room, encounter.candleMsg, () => nextScene(room));
      }
    });
  });
}

function getServerEncounterNarration(k, idx, living) {
  const npcName = living.length > 0 ? living[0].name : null;

  if (idx === 0) {
    if (k === 'the_hospital') return [
      'The corridor ahead is blocked\u2014a gurney wedged at an angle. The floor is wet with something dark.',
      'You can hear water running somewhere. The sound is rhythmic. Almost deliberate.'
    ];
    if (k === 'the_woods') return [
      'A tree has fallen across the path\u2014sheared clean, as if something enormous bit through it.',
      'The undergrowth beyond is thick and woven tight. The forest doesn\u2019t want you to go this way.'
    ];
    if (k === 'the_bunker') return [
      'A bulkhead ahead has been sealed\u2014the wheel lock frozen with rust. Frost patterns spread across the surface.',
      'The air coming through the seams smells different. Colder. Older.'
    ];
    if (k === 'the_ship') return [
      'The passage ahead is ankle-deep in dark water. Something clanks rhythmically in the depths below.',
      'The ship groans around you. A door ahead swings on its hinges with the rhythm of something breathing.'
    ];
    if (k === 'the_church') return [
      'A pew has been dragged across the nave. The wood is scored with deep gouges\u2014something with claws dragged this here.',
      'Beyond the barricade, the altar candles have melted into strange shapes. Faces, almost.'
    ];
    if (k === 'the_lighthouse') return [
      'The spiral staircase ahead is missing three steps. The wind howls up through the gap.',
      'Salt spray coats every surface. The metal railing is slick and treacherous.'
    ];
    return [
      'The way ahead narrows. Debris blocks the path\u2014fragments of a world that was.',
      'The air changes. Thicker. Heavier. The dark doesn\u2019t want you to reach what\u2019s ahead.'
    ];
  }

  if (idx === 1) {
    if (k === 'the_hospital') return [
      'A presence in the room to your left. Through the ajar door, a shape. Standing. Still.',
      npcName ? `${npcName} grabs someone\u2019s arm. \u201CDon\u2019t look at it. If you look at it, it knows.\u201D` : 'Every instinct screams not to look directly at it.'
    ];
    if (k === 'the_woods') return [
      'Between the trees, something watches. The bark of the nearest pine ripples with the suggestion of a face.',
      npcName ? `${npcName} points at the ground. Footprints. Too many toes.` : 'Footprints in the mud. Too many toes. Going in every direction at once.'
    ];
    if (k === 'the_bunker') return [
      'The security camera in the corner moves. Tracks you. The red light is on.',
      npcName ? `${npcName} freezes. \u201CThe shadows are wrong.\u201D And they\u2019re right.` : 'Your shadows are pointing toward the light source, not away from it.'
    ];
    if (k === 'the_ship') return [
      'Through a porthole, something looks in. The porthole faces an interior corridor. But something is on the other side.',
      npcName ? `${npcName} stares at the ceiling. Something scrapes across the deck overhead.` : 'Something scrapes across the deck overhead. Following your path exactly.'
    ];
    return [
      'The darkness shifts. Something in the dark has noticed you.',
      'You can feel eyes on you. Not human eyes. Something older, colder, more patient.'
    ];
  }

  if (idx === 2) {
    if (k === 'the_hospital') return [
      'The only way forward is through the surgical wing. The double doors are smeared with handprints.',
      'Surgical instruments litter the floor. The operating tables are empty, but the restraints are buckled.'
    ];
    if (k === 'the_woods') return [
      'A ravine cuts across the trail. The bottom is lost in darkness.',
      'A fallen log bridges the gap, slick with moss. It bows under your weight when you test it.'
    ];
    if (k === 'the_bunker') return [
      'The ventilation shaft is the only way through. Barely wide enough for one person.',
      'Halfway through, the shaft branches. Both directions smell wrong.'
    ];
    if (k === 'the_ship') return [
      'The next compartment is flooded to chest height. The water is black and perfectly still.',
      'You\u2019ll have to wade through. Your light will be above the water. You will not be.'
    ];
    return [
      'The path ahead demands effort, courage, or luck. The way is treacherous.',
      'Every step forward is earned. The environment itself seems designed to stop you.'
    ];
  }

  if (idx === 3) {
    if (npcName) return [
      `${npcName} stops. Their breathing is wrong\u2014too fast, too shallow.`,
      `\u201CTell me we\u2019re going to make it,\u201D ${npcName} says. Not with hope\u2014with desperation.`
    ];
    return [
      'Exhaustion pulls at the group like an undertow. The thought of stopping gets louder.',
      'But there\u2019s still fire in your hands. Not yet. Not while the flame holds.'
    ];
  }

  // idx === 4
  if (k === 'the_hospital') return [
    'A door slams behind you. Then another. A chain of slamming doors racing toward you.',
    'The sound stops one door away. Silence. Then the handle turns.'
  ];
  if (k === 'the_woods') return [
    'The ground changes. Springy, organic, warm. The forest floor is breathing.',
    'A low frequency rises from the earth. You feel it in your chest. The trees lean in.'
  ];
  if (k === 'the_bunker') return [
    'The lights blaze to life for exactly three seconds. You see what\u2019s on the ceiling.',
    'Then darkness again. But now you know what\u2019s there.'
  ];
  if (k === 'the_ship') return [
    'The ship lurches. Something massive strikes the hull. The floor tilts.',
    'Emergency klaxons blare once, then silence. The angle is different now.'
  ];
  return [
    'It comes fast. A rush of cold air, and suddenly They are close. Closer than ever.',
    'For one frozen moment, you are face to face with the dark itself.'
  ];
}

function getServerEncounterContent(idx, living) {
  const npcName = living.length > 0 ? living[0].name : null;

  if (idx === 0) {
    return {
      choices: [
        'Find a way around the obstruction.',
        'Clear the path by force.',
        'Look for something useful in the debris.',
        'Move through carefully and quietly.',
        npcName ? `Have ${npcName} help clear it.` : 'Search for another route entirely.'
      ],
      actions: [
        'Searching for an alternate route...',
        'Brute force. Sometimes the only way through is through.',
        'Picking through the wreckage for anything useful.',
        'Slow. Deliberate. Each step placed with care.',
        npcName ? `Working together with ${npcName} at the obstruction.` : 'Doubling back, looking for any opening.'
      ],
      success: [
        'A gap. Tight, but passable. You squeeze through.',
        'The obstruction gives way. The path is clear, for now.',
        'Something useful found. Small victories in the dark.',
        'Through without disturbing a thing. Like ghosts.',
        'The way forward reveals itself. Not safe\u2014but passable.'
      ],
      fail: [
        'Dead end. The detour costs precious time.',
        'The noise echoes. You\u2019ve announced yourselves.',
        'Nothing useful. The dark picked this place clean.',
        'A misstep. Something crashes. The sound carries far.',
        'It doesn\u2019t work. And the effort draws attention.'
      ],
      candleMsg: 'The struggle costs a flame.'
    };
  }

  if (idx === 1) {
    return {
      choices: [
        'Don\u2019t look. Keep moving.',
        'Hold up your light. Let it see you.',
        'Go absolutely still.',
        'Circle wide around it.',
        'Speak to it. Words are all you have.'
      ],
      actions: [
        'Eyes forward. Don\u2019t acknowledge it.',
        'Raising the flame like a shield.',
        'Freezing. Every muscle locked.',
        'A wide arc around the presence.',
        'Words cut the silence. Primal. Desperate.'
      ],
      success: [
        'It lets you pass. Not escape\u2014permission. The distinction matters.',
        'The light pushes it back. Not far. But enough.',
        'An eternity of stillness. Then the presence withdraws.',
        'The detour works. Its attention slides away.',
        'Something shifts in the darkness\u2014not retreat, but recognition.'
      ],
      fail: [
        'It moves. Faster than anything that size should move.',
        'The light gutters. The presence surges forward.',
        'A gasp betrays you. It turns.',
        'The wide path leads closer. It was herding you.',
        'Your voice cracks. The silence that follows is predatory.'
      ],
      candleMsg: 'The watcher claims a flame as tribute.'
    };
  }

  if (idx === 2) {
    return {
      choices: [
        'Cross carefully, testing every step.',
        'Move fast\u2014speed is safer than caution.',
        'Find another way across.',
        'Secure a path for everyone.',
        'Close your eyes and trust instinct.'
      ],
      actions: [
        'One step. Then another. Each a negotiation with fate.',
        'No time to think. Just run.',
        'There must be another way.',
        'Going first, marking the safe path.',
        'Eyes closed. In the dark behind your lids, the darkness is the same.'
      ],
      success: [
        'Across. Hands shaking, but on the other side.',
        'Speed saves you. The passage shifts behind you.',
        'The longer route opens up\u2014harder, but safer.',
        'The path holds. A small miracle.',
        'Instinct guides true. Your body knows what your mind can\u2019t process.'
      ],
      fail: [
        'The passage shifts beneath you. Something gives way.',
        'Too fast. Something critical missed.',
        'The alternate route leads somewhere worse.',
        'The path fails halfway across.',
        'Instincts scream too late.'
      ],
      candleMsg: 'A flame is lost in the crossing.'
    };
  }

  if (idx === 3) {
    return {
      choices: [
        'Offer words of comfort.',
        'Share a truth. Something real.',
        'Push forward. Stopping means never starting.',
        'Let the moment pass in silence.',
        'Channel the pain into purpose.'
      ],
      actions: [
        'Speaking softly. Words small but real.',
        'Saying something true. Something never said aloud.',
        'No time for this. Keep moving.',
        'Waiting. The dark waits too.',
        'Pain becomes fuel.'
      ],
      success: [
        'Something loosens. Not hope\u2014but the absence of despair.',
        'The truth hangs between you like a lifeline.',
        'Forward momentum carries past the breaking point.',
        'The silence becomes shared. A moment of humanity.',
        'The pain refines into something useful and yours.'
      ],
      fail: [
        'The words fall into the dark like stones. Gone.',
        'The truth is too heavy. It breaks instead of builds.',
        'Pushing too hard. Something snaps.',
        'The silence stretches too long. The dark fills it.',
        'The pain consumes instead of fueling.'
      ],
      candleMsg: 'The weight of it all claims a flame.'
    };
  }

  // idx === 4
  return {
    choices: [
      'Run. Now. Don\u2019t look back.',
      'Stand your ground. Face it.',
      'Hide. Find cover.',
      'Use something as a barrier.',
      'Scream. Fill the dark with sound.'
    ],
    actions: [
      'Legs moving before minds catch up. Pure survival.',
      'Planting feet. The darkness rushes in.',
      'Down. Small. Silent. Pressing into cover.',
      'Grabbing the nearest thing as a shield.',
      'The scream tears out\u2014raw, primal, human.'
    ],
    success: [
      'Faster. Just barely. The pursuit fades\u2014for now.',
      'Holding. Against all odds. It retreats.',
      'They pass. So close. But they pass.',
      'The barrier holds. The darkness withdraws.',
      'The sound shocks them. Enough time to move.'
    ],
    fail: [
      'Not fast enough. Something cold catches you.',
      'The dark is stronger. It always was.',
      'A heartbeat too loud betrays you.',
      'The barrier crumbles like paper.',
      'The scream dies in your throat.'
    ],
    candleMsg: 'The close call claims a flame.'
  };
}

// ===== GAME LENGTH / SCENE LIST =====
function getSceneList(room) {
  return ['scene1', 'scene2', 'scene3', 'scene4', 'scene5', 'scene6', 'scene7', 'scene8', 'scene9', 'scene10'];
}

function getInitialCandles(room) {
  // Always 10 candles regardless of game length.
  // Game length affects number of scenes, not candles.
  return 10;
}

const SCENE_FUNCTIONS = {
  scene1,
  scene2,
  scene3,
  scene4,
  scene5,
  scene6,
  scene7,
  scene8,
  scene9,
  scene10,
};

function nextScene(room) {
  // Reset candle-loss-per-scene flag and process any deferred losses
  room.state.candleLostThisScene = false;
  room._sceneEncounterIdx = 0;
  if (room._deferredCandleLosses && room._deferredCandleLosses.length > 0) {
    const deferred = room._deferredCandleLosses.shift();
    if (deferred) {
      loseCandle(room, deferred.reason, deferred.callback);
      return;
    }
  }
  room._deferredCandleLosses = [];

  room.state.sceneIndex++;
  if (room.state.sceneIndex >= room.state.sceneList.length) {
    theEnd(room);
    return;
  }
  const sceneName = room.state.sceneList[room.state.sceneIndex];
  const fn = SCENE_FUNCTIONS[sceneName];
  // Gather recent truth narratives for the transition
  const truthNarratives = [];
  if (room.state.truths.length > 0) {
    const recentTruths = room.state.truths.slice(-3);
    recentTruths.forEach(t => {
      truthNarratives.push(`A truth echoes in the dark: \u201C${t.text}\u201D`);
    });
  }
  // Emit world-dark transition (styled text shown client-side)
  io.to(room.code).emit('world_dark_transition', { truthNarratives });
  startVote(room, '', ['The world is dark.<br>And we are still alive.'], () => {
    if (fn) fn(room);
  });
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

function getTruthNarrative(truth, scenarioKey) {
  const scenarios = {
    the_hospital: [
      `In the hospital corridors, "${truth}" echoes off the tile walls. The emergency lights flicker in response, as if the building itself acknowledges what you know.`,
      `"${truth}" \u2014 the words carry weight here among the empty gurneys and abandoned wards. Somewhere below, something pauses in its hunting. It heard you.`,
    ],
    the_woods: [
      `The forest absorbs "${truth}" like it absorbs all sound. But the trees seem to lean closer, as if your words have taken root in the dark soil.`,
      `"${truth}" \u2014 the wind carries it through the pines. For a moment, the scratching sounds from the tree line fall silent.`,
    ],
    the_bunker: [
      `Deep underground, "${truth}" reverberates through the concrete. The walls seem to contract, then expand, as if breathing your words back to you.`,
      `"${truth}" settles into the recycled air. The ventilation hums a note lower, acknowledging what you've spoken into the dark.`,
    ],
    the_ship: [
      `On the black ocean, "${truth}" is swallowed by the fog. The hull groans as if the ship itself carries the weight of your words.`,
      `"${truth}" \u2014 even the dark water seems to still for a moment, the constant lapping against the hull falling silent.`,
    ],
    the_church: [
      `"${truth}" rises to the vaulted ceiling like a prayer. The remaining stained glass catches no light, but seems to glow faintly from within.`,
      `In the cathedral, "${truth}" carries the weight of confession. The stone saints watch with blind eyes, but they are listening.`,
    ],
    the_lighthouse: [
      `"${truth}" spirals up the lighthouse stairs with the wind. The great lens above turns, though the motor died long ago.`,
      `At the edge of the world, "${truth}" is the only light left. The waves crash in approval against the rocks far below.`,
    ],
  };
  const fallback = [
    `"${truth}" \u2014 the words hang in the air, heavy with meaning. The darkness shifts around you, acknowledging what you've spoken.`,
    `"${truth}" settles into the silence like a stone dropped in still water. Ripples of meaning spread outward into the dark.`,
  ];
  const pool = scenarios[scenarioKey] || fallback;
  return pool[Math.floor(Math.random() * pool.length)];
}

function loseCandle(room, reason, callback) {
  // Defer additional candle losses within the same scene
  if (room.state.candleLostThisScene && room.state.candles > 1) {
    if (!room._deferredCandleLosses) room._deferredCandleLosses = [];
    room._deferredCandleLosses.push({ reason, callback });
    if (callback) setTimeout(callback, 1500);
    return false;
  }
  room.state.candleLostThisScene = true;
  room.state.candles--;
  room.state.dicePool = Math.max(1, room.state.dicePool - 1);
  if (reason) addNarration(room, reason);
  // Update darkness dice
  room.state.darknessDice = Math.max(0, 10 - room.state.dicePool);
  io.to(room.code).emit('candle_lost', {
    remaining: room.state.candles,
    reason: `A candle goes out \u2014 ${room.state.candles} remain`,
  });
  io.to(room.code).emit('darkness_dice_update', { darknessDice: room.state.darknessDice });
  broadcastState(room);
  if (room.state.candles <= 0) {
    setTimeout(() => theEnd(room), 2500);
    return true;
  }

  // Collect truths: one per remaining candle, round-robin starting from last actor
  const remaining = room.state.candles;
  const players = Array.from(room.players.values()).filter(p => p.connected);
  if (players.length > 0) {
    // Find starting index (last actor or first player)
    let startIdx = 0;
    if (room.state.lastActorId) {
      const idx = players.findIndex(p => p.id === room.state.lastActorId);
      if (idx >= 0) startIdx = idx;
    }

    addNarration(room, `${remaining} candle${remaining === 1 ? ' remains' : 's remain'}. Speak ${remaining} truth${remaining === 1 ? '' : 's'}.`);

    let truthsCollected = 0;
    function collectNextTruth() {
      if (truthsCollected >= remaining) {
        // Show bulleted list of truths
        addNarration(room, "These things are true:");
        const recentTruths = room.state.truths.slice(-remaining);
        recentTruths.forEach(t => {
          addNarration(room, `\u2022 ${t.text}`, 'dialogue');
        });
        // Scenario-aware truth narratives — a few sentences weaving each truth into the story
        const scenarioKey = room.settings.scenario || 'the_bunker';
        const truthNarratives = recentTruths.map(t => {
          return getTruthNarrative(t.text, scenarioKey);
        });
        truthNarratives.forEach(line => {
          addNarration(room, line, 'system');
        });
        // Emit world_dark_transition with truth narratives
        io.to(room.code).emit('world_dark_transition', { truthNarratives });
        startVote(room, '', ['The world is dark.<br>And we are still alive.'], () => {
          if (callback) callback();
        });
        return;
      }
      const playerIdx = (startIdx + truthsCollected) % players.length;
      const player = players[playerIdx];
      const prompts = [
        "What truth do you speak?",
        "What do you know to be true?",
        "What truth does the darkness reveal?",
        "What truth do you carry?",
      ];
      const prompt = prompts[Math.floor(Math.random() * prompts.length)];

      startTurnChoice(room, player.id, `${player.name}: ${prompt} (Truth ${truthsCollected + 1} of ${remaining})`, [], (choice, text) => {
        // text comes from freeform input
      }, true); // force text input mode

      // Use a special truth collection event
      io.to(player.id).emit('collect_truth', {
        truthNum: truthsCollected + 1,
        totalTruths: remaining,
        prompt: prompt,
      });

      // Listen for truth response
      const handler = (data) => {
        if (!data.truth) { truthsCollected++; collectNextTruth(); return; }
        room.state.truths.push({ player: player.name, text: data.truth });
        addNarration(room, `\u201C${data.truth}\u201D \u2014 ${player.name}`);
        io.to(room.code).emit('truth_spoken', { player: player.name, truth: data.truth });
        truthsCollected++;
        collectNextTruth();
      };
      const socket = io.sockets.sockets.get(player.id);
      if (socket) {
        socket.once('submit_truth', handler);
      } else {
        truthsCollected++;
        collectNextTruth();
      }
    }

    setTimeout(collectNextTruth, 2500);
  } else {
    if (callback) setTimeout(callback, 2500);
  }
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
  return Array.from(room.players.entries())
    .filter(([, p]) => p.alive !== false)
    .map(([id]) => id);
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
  room.state.candleLostThisScene = false;
  room.state.darknessDice = Math.max(0, 10 - room.state.dicePool);
  room._deferredCandleLosses = [];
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

  // Build scene-setting lines for the client to display with slow delays
  const settingLines = [];
  settingLines.push({ text: scenario.name.toUpperCase(), cls: 'scene-title' });
  scenario.intro.forEach(line => settingLines.push({ text: line, cls: '' }));

  // Add atmospheric setting lines based on scenario
  const atmosphereLines = getAtmosphereLines(room.state.scenarioKey);
  atmosphereLines.forEach(line => settingLines.push({ text: line, cls: '' }));

  // NPC introductions
  room.state.npcs.forEach(n => {
    settingLines.push({ text: `${n.name} \u2014 ${n.desc}.`, cls: '' });
  });

  // Player character introductions
  for (const p of room.players.values()) {
    if (p.character) {
      settingLines.push({ text: `${p.character.name} \u2014 ${p.character.background}, driven by ${p.character.virtue}, haunted by ${p.character.vice}.`, cls: '' });
    }
  }

  // Inventory summary
  for (const p of room.players.values()) {
    if (p.character && p.pocketItems) {
      settingLines.push({ text: `${p.character.name} carries: ${p.pocketItems}`, cls: '' });
    }
  }

  // Also add to the server narrative log
  settingLines.forEach(line => {
    room.state.narrativeLog.push({ text: line.text, cls: line.cls, ts: Date.now() });
  });

  broadcastState(room);

  // Emit scene_setting event for client to render with slow delays
  io.to(room.code).emit('scene_setting', { lines: settingLines });

  // Wait for all players to click through, or auto-advance after timeout
  let settingDoneCount = 0;
  const totalAlive = Array.from(room.players.values()).filter(p => p.alive !== false).length;
  const settingTimeout = setTimeout(() => {
    startFirstScene();
  }, 60000); // 60s max wait

  function startFirstScene() {
    clearTimeout(settingTimeout);
    const firstSceneName = room.state.sceneList[0];
    const firstFn = SCENE_FUNCTIONS[firstSceneName];
    if (firstFn) firstFn(room);
  }

  // Listen for scene_setting_done from each player
  for (const [sid] of room.players) {
    const playerSocket = io.sockets.sockets.get(sid);
    if (playerSocket) {
      playerSocket.once('scene_setting_done', () => {
        settingDoneCount++;
        if (settingDoneCount >= totalAlive) {
          startFirstScene();
        }
      });
    }
  }
}

function scene1(room) {
  room.state.scene = 1;
  room.state.candleLostThisScene = false;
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
        loseCandle(room, 'Something crashes in the dark. A light shatters.', () => setTimeout(() => nextScene(room), 1500));
        return;
      }
      continueCurrentScene(room);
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
        loseCandle(room, 'In the confusion, a candle is knocked over and dies.', () => setTimeout(() => nextScene(room), 1500)); return;
      }
      continueCurrentScene(room);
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
        loseCandle(room, 'A candle gutters and dies in a draft from nowhere.', () => setTimeout(() => nextScene(room), 1500)); return;
      }
      continueCurrentScene(room);
    });
  } else {
    addNarration(room, 'Patience. Observation. The luxury of those who still have time.');
    addNarration(room, 'You wait. And waiting costs.');
    room.state.flags.scene1 = 'cautious';
    continueCurrentScene(room);
  }
}

function scene2(room) {
  room.state.scene = 2;
  room.state.candleLostThisScene = false;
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
          loseCandle(room, 'In the chaos, a candle is crushed underfoot.', () => setTimeout(() => nextScene(room), 1500)); return;
        }
        continueCurrentScene(room);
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
          loseCandle(room, 'A candle surrenders.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else {
      addNarration(room, 'You hurl something into the dark. The clatter echoes.');
      doAttempt(room, 'Misdirect the creature', 1, 0, success => {
        if (success) {
          addNarration(room, 'It works. You hear it move away, following the noise.');
        } else {
          addNarration(room, 'The sound draws more of Them. Wrong call.');
          loseCandle(room, 'The temperature drops. A flame dies.', () => setTimeout(() => nextScene(room), 1500)); return;
        }
        continueCurrentScene(room);
      });
    }
  });
}

function scene3(room) {
  room.state.scene = 3;
  room.state.candleLostThisScene = false;
  room.state.dicePool = Math.max(2, room.state.dicePool - 1);
  room.state.darknessDice = Math.max(0, 10 - room.state.dicePool);
  io.to(room.code).emit('darkness_dice_update', { darknessDice: room.state.darknessDice });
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
      continueCurrentScene(room); return;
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
    continueCurrentScene(room);
  });
}

function scene4(room) {
  room.state.scene = 4;
  room.state.candleLostThisScene = false;
  room.state.dicePool = Math.max(2, room.state.dicePool - 1);
  room.state.darknessDice = Math.max(0, 10 - room.state.dicePool);
  io.to(room.code).emit('darkness_dice_update', { darknessDice: room.state.darknessDice });
  addNarration(room, 'SCENE IV \u2014 THE BETRAYAL', 'scene-title');

  scene4_content(room);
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
            loseCandle(room, 'The stolen lantern goes dark.', () => setTimeout(() => nextScene(room), 1500)); return;
          }
          continueCurrentScene(room);
        });
      } else if (c === 1) {
        addNarration(room, `You watch ${betrayer.name} go. You never hear the scream.`);
        betrayer.alive = false;
        continueCurrentScene(room);
      } else if (c === 2) {
        doAttempt(room, `Restrain ${betrayer.name}`, 1, 0, success => {
          if (success) {
            addNarration(room, 'You get the lantern back. But the look in their eyes\u2026');
            betrayer.trust = -2;
          } else {
            addNarration(room, `${betrayer.name} pushes past and runs.`);
            betrayer.alive = false;
            loseCandle(room, 'A flame lost in the scuffle.', () => setTimeout(() => nextScene(room), 1500)); return;
          }
          continueCurrentScene(room);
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
            loseCandle(room, 'Another flame consumed.', () => setTimeout(() => nextScene(room), 1500)); return;
          }
          continueCurrentScene(room);
        });
      }
    });
  } else {
    addNarration(room, 'The NPCs are gone. It\u2019s just you survivors now. The dark is more honest when you\u2019re alone in it.');
    continueCurrentScene(room);
  }
}

function scene5(room) {
  room.state.scene = 5;
  room.state.candleLostThisScene = false;
  addNarration(room, 'SCENE V \u2014 THE DESPERATE HOUR', 'scene-title');

  scene5_content(room);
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
          loseCandle(room, 'Panic eats light.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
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
          loseCandle(room, 'Light is consumed.', () => setTimeout(() => nextScene(room), 1500)); return;
        }
        continueCurrentScene(room);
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
          addNarration(room, 'But you\u2019re past them.');
        } else if (s === 1 && living.length > 0) {
          const helper = living[0];
          addNarration(room, `${helper.name}: \u201CGo. Remember me.\u201D`);
          helper.alive = false;
        } else {
          // Apply gore and self_harm filter to blood sacrifice narration
          if (hasGore || hasSelfHarm) {
            addNarration(room, 'You leave a trail to draw them away.');
          } else {
            addNarration(room, 'Blood on the ground. They descend on it. You move.');
          }
          room.state.dicePool = Math.max(1, room.state.dicePool - 1);
        }
        continueCurrentScene(room);
      });
    }
  });
}

function scene6(room) {
  room.state.scene = 6;
  room.state.candleLostThisScene = false;
  addNarration(room, 'SCENE VI \u2014 THE RECKONING', 'scene-title');

  scene6_content(room);
}

function scene6_content(room) {
  addNarration(room, 'There is no safe place. The dark is everywhere and it is forever.');
  addNarration(room, 'The only question: what do you do with your last light?');

  // Each player gets their moment of truth
  const playerIds = getPlayerOrder(room);
  let pIdx = 0;

  function nextMoment() {
    if (pIdx >= playerIds.length) {
      // All moments done, proceed to next scene
      continueCurrentScene(room);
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

function scene7(room) {
  room.state.scene = 7;
  room.state.candleLostThisScene = false;
  room.state.dicePool = Math.max(2, room.state.dicePool - 1);
  room.state.darknessDice = Math.max(0, 10 - room.state.dicePool);
  io.to(room.code).emit('darkness_dice_update', { darknessDice: room.state.darknessDice });
  addNarration(room, 'SCENE VII \u2014 THE BREAKING POINT', 'scene-title');
  addNarration(room, 'The supplies are gone. The water is gone. The patience is gone.');
  addNarration(room, 'Someone snaps. It was only a matter of time.');

  const playerIds = getPlayerOrder(room);
  const spotlightId = playerIds[Math.floor(Math.random() * playerIds.length)];
  const spotlightPlayer = room.players.get(spotlightId);
  const charName = spotlightPlayer?.character?.name || spotlightPlayer?.name || 'Someone';

  addNarration(room, `${charName} feels the cracks widening.`);

  startVote(room, 'The group is fraying. What do you do?', [
    'Hold it together. Force calm through sheer will.',
    'Let the anger out. Better to burn than to break.',
    'Find something \u2014 anything \u2014 to share. A scrap of food, a memory.',
    'Walk away. Take a moment alone in the dark.'
  ], c => {
    if (c === 0) {
      doAttempt(room, 'Hold the group together by force of will', 1, 0, success => {
        if (success) {
          addNarration(room, 'The words land. Not perfectly, but enough. The fractures hold.');
          room.state.flags.group_held = true;
        } else {
          addNarration(room, 'The words bounce off walls of exhaustion. Someone shoves someone. A light falls.');
          loseCandle(room, 'A candle shatters on the ground.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else if (c === 1) {
      addNarration(room, 'The shouting echoes. The dark listens.');
      doAttempt(room, 'Channel the rage into something useful', 1, 0, success => {
        if (success) {
          addNarration(room, 'The anger becomes fuel. You smash through an obstacle that patience never could.');
          room.state.flags.rage_fuel = true;
        } else {
          addNarration(room, 'The noise draws Them. Of course it does.');
          loseCandle(room, 'They come for the sound. A flame pays the price.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else if (c === 2) {
      addNarration(room, 'You share what little remains. It is not enough. But the gesture is.');
      doAttempt(room, 'Rally the group through shared sacrifice', 1, 0, success => {
        if (success) {
          addNarration(room, 'For a moment, the hunger fades. Something warmer takes its place.');
        } else {
          addNarration(room, 'They take it and want more. There is no more.');
          loseCandle(room, 'Desperation snuffs another flame.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else {
      addNarration(room, 'You step into the dark. Alone. The silence is a relief and a threat.');
      doAttempt(room, 'Survive a moment alone in the darkness', 2, 0, success => {
        if (success) {
          addNarration(room, 'You come back. Steadier. The dark gave you nothing, but it took nothing either.');
        } else {
          addNarration(room, 'Something follows you back. You feel it behind you, closer than your shadow.');
          loseCandle(room, 'A candle dies in the draft of something unseen.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    }
  });
}

function scene8(room) {
  room.state.scene = 8;
  room.state.candleLostThisScene = false;
  room.state.dicePool = Math.max(2, room.state.dicePool - 1);
  room.state.darknessDice = Math.max(0, 10 - room.state.dicePool);
  io.to(room.code).emit('darkness_dice_update', { darknessDice: room.state.darknessDice });
  addNarration(room, 'SCENE VIII \u2014 THE HUNTED', 'scene-title');
  addNarration(room, 'They are not waiting anymore. They are coming.');
  addNarration(room, 'You can hear Them behind you. Beside you. The gap between you and Them is shrinking.');

  const npcs = livingNpcs(room);
  if (npcs.length > 0) {
    addNarration(room, `${npcs[0].name} looks back. \u201CDon\u2019t stop. Whatever you do, don\u2019t stop.\u201D`);
  }

  startVote(room, 'They are hunting you. Nowhere to hide. What do you do?', [
    'Run. Don\u2019t look back.',
    'Set an ambush. Turn the hunt around.',
    'Split up. Scatter. Make Them choose.',
    'Stand together. Make them come to you.'
  ], c => {
    if (c === 0) {
      doAttempt(room, 'Outrun the darkness itself', 2, 0, success => {
        if (success) {
          addNarration(room, 'Your lungs burn. Your legs scream. But you are faster than death. For now.');
        } else {
          addNarration(room, 'Not fast enough. Something catches the slowest.');
          const npc = livingNpcs(room).length > 0 ? livingNpcs(room)[livingNpcs(room).length - 1] : null;
          if (npc) {
            addNarration(room, `${npc.name} stumbles. You hear them fall behind you.`);
            npc.alive = false;
          }
          loseCandle(room, 'The chase claims a light.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else if (c === 1) {
      addNarration(room, 'You stop. You turn. You become the predator.');
      doAttempt(room, 'Spring a trap on the hunters', 2, 0, success => {
        if (success) {
          addNarration(room, 'It works. The sound They make when surprised is almost human. Almost.');
          room.state.flags.hunters_surprised = true;
        } else {
          addNarration(room, 'They don\u2019t fall for it. They are smarter than you feared.');
          loseCandle(room, 'The failed trap costs you dearly.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else if (c === 2) {
      addNarration(room, 'You scatter like sparks from a dying fire.');
      doAttempt(room, 'Survive the separation', 1, 0, success => {
        if (success) {
          addNarration(room, 'You find each other again. Somehow. The relief is painful.');
        } else {
          addNarration(room, 'Not everyone comes back.');
          const npc = livingNpcs(room).length > 0 ? livingNpcs(room)[0] : null;
          if (npc) {
            addNarration(room, `${npc.name} never reappears. You wait as long as you dare.`);
            npc.alive = false;
          }
          loseCandle(room, 'Another light lost in the scattering.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else {
      addNarration(room, 'Shoulder to shoulder. If you die, you die together.');
      doAttempt(room, 'Hold the line against the darkness', 2, 0, success => {
        if (success) {
          addNarration(room, 'They circle. They test. They withdraw. You held.');
          room.state.flags.stood_together = true;
        } else {
          addNarration(room, 'The line breaks. They pour through like water through a crack.');
          loseCandle(room, 'The line cost everything.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    }
  });
}

function scene9(room) {
  room.state.scene = 9;
  room.state.candleLostThisScene = false;
  addNarration(room, 'SCENE IX \u2014 THE SACRIFICE', 'scene-title');
  addNarration(room, 'You cannot keep everything. Something must be given up.');
  addNarration(room, 'The dark demands a price. It always has.');

  scene9_content(room);
}

function scene9_content(room) {
  const living = livingNpcs(room);
  const playerIds = getPlayerOrder(room);
  const spotlightId = playerIds[Math.floor(Math.random() * playerIds.length)];
  const spotlightPlayer = room.players.get(spotlightId);
  const charName = spotlightPlayer?.character?.name || spotlightPlayer?.name || 'Someone';

  addNarration(room, `${charName} realizes what must be done. The cost is clear.`);

  const choices = ['Sacrifice your last comfort \u2014 burn something precious for light.'];
  if (living.length > 0) {
    choices.push(`Let ${living[0].name} make their choice. They\u2019ve been wanting to.`);
  }
  choices.push('Offer yourself as bait. Draw Them away.');
  choices.push('Sacrifice nothing. Refuse the dark its price.');

  startVote(room, 'The dark demands a sacrifice. What do you give?', choices, c => {
    if (c === 0) {
      addNarration(room, 'Something beloved burns. The flame is small, but it holds.');
      doAttempt(room, 'Make the sacrifice count', 1, 0, success => {
        if (success) {
          addNarration(room, 'The sacrifice is accepted. The path clears, just a little.');
          room.state.flags.sacrifice_accepted = true;
        } else {
          addNarration(room, 'It burns and the dark swallows it and asks for more.');
          loseCandle(room, 'The sacrifice was not enough.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else if (c === 1 && living.length > 0) {
      const npc = living[0];
      addNarration(room, `${npc.name} steps forward. No hesitation. No farewell.`);
      addNarration(room, `\u201CThis is what I was always going to do,\u201D ${npc.name} says.`);
      npc.alive = false;
      doAttempt(room, `${npc.name}\u2019s sacrifice buys time`, 1, 1, success => {
        if (success) {
          addNarration(room, `${npc.name} is gone. But the way forward opens.`);
        } else {
          addNarration(room, `${npc.name} is gone. And it wasn\u2019t enough.`);
          loseCandle(room, 'The sacrifice is consumed by the dark.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else if ((c === 1 && living.length === 0) || c === 2) {
      addNarration(room, 'You step forward. \u201CMe. Take me.\u201D');
      doAttempt(room, 'Survive the offering of yourself', 2, 0, success => {
        if (success) {
          addNarration(room, 'They reach for you and recoil. Something in you burns Them.');
          room.state.flags.self_offered = true;
        } else {
          addNarration(room, 'They take what you offered. A piece of you doesn\u2019t come back.');
          room.state.dicePool = Math.max(1, room.state.dicePool - 1);
          loseCandle(room, 'Part of you goes dark.', () => setTimeout(() => nextScene(room), 1500));
          return;
        }
        continueCurrentScene(room);
      });
    } else {
      addNarration(room, 'You refuse. The dark will take what it wants regardless.');
      doAttempt(room, 'Defy the darkness and keep everything', 2, 0, success => {
        if (success) {
          addNarration(room, 'Defiance. The oldest light. It burns in you still.');
        } else {
          addNarration(room, 'The dark takes double for your refusal.');
          loseCandle(room, 'Defiance has a price.', () => {
            loseCandle(room, 'The dark takes its due.', () => setTimeout(() => nextScene(room), 1500));
          });
          return;
        }
        continueCurrentScene(room);
      });
    }
  });
}

function scene10(room) {
  room.state.scene = 10;
  room.state.candleLostThisScene = false;
  addNarration(room, 'SCENE X \u2014 THE LAST LIGHT', 'scene-title');
  addNarration(room, 'This is it. The final stand. Beyond this, there is only dark.');

  scene10_content(room);
}

function scene10_content(room) {
  addNarration(room, 'There is no safe place. The dark is everywhere and it is forever.');
  addNarration(room, 'The only question: what do you do with your last light?');

  // Each player gets their moment of truth
  const playerIds = getPlayerOrder(room);
  let pIdx = 0;

  function nextMoment() {
    if (pIdx >= playerIds.length) {
      // All moments done, proceed to the end
      setTimeout(() => theEnd(room), 2000);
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
    player.pocketItems = charData.pocketItems || '';
    player.ready = true;
    broadcastState(room);

    // Check if all players ready
    const allReady = Array.from(room.players.values()).every(p => p.ready);
    if (allReady) {
      beginStory(room);
    }
  });

  socket.on('vote', ({ choiceId, choice, customAction }) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    if (choiceId !== room.state.currentChoiceId) return;

    // For turn choices, only the active player can vote
    if (room.state.activePlayerId && socket.id !== room.state.activePlayerId) return;

    // Dead players cannot vote
    const voter = room.players.get(socket.id);
    if (voter && voter.alive === false) return;

    // Handle custom freeform action
    if (choice === -1 && customAction) {
      const safeAction = String(customAction).slice(0, 300);
      const charName = voter.character ? voter.character.name : voter.name;
      addNarration(room, `${charName}: \u201C${safeAction}\u201D`, 'dialogue');
      // Treat custom action as choosing the first option for resolution
      choice = 0;
    }

    room.state.votes.set(socket.id, choice);
    room.state.lastActorId = socket.id;

    // Count only alive players for vote threshold
    const alivePlayers = Array.from(room.players.values()).filter(p => p.alive !== false);
    const aliveCount = alivePlayers.length;

    // Broadcast vote count
    io.to(room.code).emit('vote_update', {
      count: room.state.votes.size,
      total: room.state.activePlayerId ? 1 : aliveCount,
    });

    const needed = room.state.activePlayerId ? 1 : aliveCount;
    if (room.state.votes.size >= needed) {
      resolveVote(room);
    }
  });

  socket.on('manual_extinguish', ({ narrative }) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    // Only allow during active game scenes
    if (room.state.phase !== 'playing') return;
    const player = room.players.get(socket.id);
    if (!player || player.alive === false) return;
    if (room.state.candles <= 0) return;

    const safeNarrative = String(narrative || '').slice(0, 500);
    const charName = player.character ? player.character.name : player.name;
    addNarration(room, `${charName} reaches out and extinguishes a flame.`);
    if (safeNarrative) {
      addNarration(room, `\u201C${safeNarrative}\u201D \u2014 ${charName}`, 'dialogue');
    }
    loseCandle(room, 'A candle is deliberately snuffed out.', () => {
      broadcastState(room);
    });
  });

  socket.on('chat_message', ({ message }) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    const player = room.players.get(socket.id);
    if (!player) return;
    const safe = String(message).slice(0, 200);
    io.to(room.code).emit('chat_message', { playerName: player.name, message: safe });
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

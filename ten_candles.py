#!/usr/bin/env python3
"""
TEN CANDLES - A Condensed Interactive Horror Game Master
Inspired by the tragic horror RPG by Stephen Dewey.

"These things are true: The world is dark. And we are alive."
"""

import random
import time
import sys
import os
import textwrap

# --- Display Utilities ---

WIDTH = 70

def clear():
    os.system("cls" if os.name == "nt" else "clear")

def slow_print(text, delay=0.03, width=WIDTH):
    for line in textwrap.wrap(text, width=width):
        for char in line:
            sys.stdout.write(char)
            sys.stdout.flush()
            time.sleep(delay)
        print()
    print()

def dramatic_pause(seconds=1.5):
    time.sleep(seconds)

def divider():
    print("-" * WIDTH)

def candle_display(candles):
    lit = "|" * candles
    dark = "." * (10 - candles)
    bar = f"  [ {lit}{dark} ]  {candles}/10 candles remain"
    print()
    print(bar)
    print()

def prompt_choice(options):
    """Display choices and return the selected index (0-based)."""
    print()
    for i, opt in enumerate(options, 1):
        wrapped = textwrap.wrap(opt, width=WIDTH - 6)
        print(f"  [{i}] {wrapped[0]}")
        for extra in wrapped[1:]:
            print(f"      {extra}")
    print()
    while True:
        try:
            raw = input("  > ").strip()
            choice = int(raw)
            if 1 <= choice <= len(options):
                print()
                return choice - 1
        except (ValueError, EOFError):
            pass
        print(f"  Enter a number 1-{len(options)}.")

def prompt_enter():
    input("  [Press Enter to continue...]")
    print()

def roll_dice(pool):
    """Roll a pool of d6s. Returns (successes, results). 6 = success."""
    results = [random.randint(1, 6) for _ in range(pool)]
    successes = sum(1 for r in results if r == 6)
    return successes, results

def show_roll(pool):
    successes, results = roll_dice(pool)
    dice_str = " ".join(str(r) for r in sorted(results, reverse=True))
    print(f"  Rolling {pool}d6:  [{dice_str}]")
    if successes > 0:
        print(f"  {successes} success(es)! (6s count)")
    else:
        print("  No successes. The darkness closes in.")
    print()
    return successes

# --- Character Creation ---

def create_character():
    clear()
    print("=" * WIDTH)
    slow_print("  T E N   C A N D L E S", delay=0.08)
    print("=" * WIDTH)
    print()
    slow_print('"These things are true: The world is dark. And we are alive."')
    dramatic_pause()
    slow_print("Ten days ago, the sky went black. No sun. No moon. No stars.")
    slow_print("Then They came. No one knows what They are. Only that They hunt in the dark.")
    slow_print("You are among the last. Your candles are all that hold Them back.")
    slow_print("But candles burn out. And so will you.")
    divider()
    dramatic_pause()

    print("  WHO ARE YOU?\n")

    print("  What is your name?")
    name = input("  > ").strip() or "The Nameless One"
    print()

    print("  Choose your background:")
    backgrounds = [
        "Paramedic - You kept people alive. Now you just try to keep yourself alive.",
        "Teacher - You taught children about the world. That world is gone.",
        "Mechanic - You fix things. But some things can't be fixed.",
        "Soldier - You were trained to fight. Nothing trained you for this.",
        "Priest - You had faith. It's harder to hold onto in the dark.",
    ]
    bg_idx = prompt_choice(backgrounds)
    background = ["paramedic", "teacher", "mechanic", "soldier", "priest"][bg_idx]

    print("  What is your VIRTUE - one thing that keeps you human?")
    virtues = [
        "Hope - You still believe tomorrow might come.",
        "Compassion - You won't leave anyone behind.",
        "Courage - You face the dark head-on.",
        "Cunning - You survive by being smarter than Them.",
        "Loyalty - The people beside you are everything.",
    ]
    v_idx = prompt_choice(virtues)
    virtue = ["hope", "compassion", "courage", "cunning", "loyalty"][v_idx]

    print("  What is your VICE - the flaw that might doom you?")
    vices = [
        "Fear - It grips you. Sometimes you freeze.",
        "Anger - The rage burns. Sometimes it burns the wrong things.",
        "Guilt - You carry the weight of those you couldn't save.",
        "Despair - A voice whispers that none of this matters.",
        "Obsession - You fixate. You lose sight of what's around you.",
    ]
    vi_idx = prompt_choice(vices)
    vice = ["fear", "anger", "guilt", "despair", "obsession"][vi_idx]

    print("  Finally, give a MOMENT OF TRUTH - a single sentence about")
    print("  what you hope to do before the end. Your last wish.")
    print('  (e.g. "I will get the children to the shelter.")')
    moment = input("  > ").strip()
    if not moment:
        moment = "I will not die without meaning."

    return {
        "name": name,
        "background": background,
        "virtue": virtue,
        "vice": vice,
        "moment": moment,
        "alive": True,
        "dice_pool": 6,
        "hope_dice": 2,
    }

# --- Scenario Data ---

SCENARIOS = {
    "the_hospital": {
        "name": "The Last Ward",
        "intro": (
            "St. Albans Hospital. Three floors of concrete and flickering emergency lights. "
            "The backup generator has maybe six hours left. The ground floor is overrun - "
            "you can hear Them down there, that wet scraping sound They make. "
            "You and a handful of survivors are barricaded on the third floor. "
            "Someone on the radio said there's an evacuation point at the harbor, "
            "twelve blocks north. Twelve blocks of pure darkness."
        ),
    },
    "the_woods": {
        "name": "The Ranger Station",
        "intro": (
            "Blackpine National Forest. The ranger station was supposed to be safe - "
            "thick walls, supplies, a radio tower. But the radio's been dead for two days "
            "and last night something tore the door off Cabin 4. "
            "There's a fire road that leads down to the highway, maybe three miles. "
            "A truck with half a tank of gas sits in the lot. "
            "The tree line is close. Too close. And the spaces between the trunks are "
            "darker than they should be."
        ),
    },
    "the_bunker": {
        "name": "The Underground",
        "intro": (
            "An old Cold War bunker beneath a government building. Sealed. Safe. "
            "Or it was, until the lights started dying one by one. "
            "There are seventeen of you down here, but the air recycler is failing "
            "and the food ran out yesterday. The only way out is up - "
            "through three levels of corridors where the emergency lighting has "
            "already gone dark. Something got in. You can hear it breathing in the walls."
        ),
    },
}

# --- Scene Engine ---

class GameMaster:
    def __init__(self, character, scenario_key):
        self.char = character
        self.candles = 10
        self.scene = 1
        self.scenario = SCENARIOS[scenario_key]
        self.scenario_key = scenario_key
        self.npcs = self._init_npcs()
        self.inventory = self._init_inventory()
        self.flags = {}
        self.darkened = False  # final darkening

    def _init_npcs(self):
        if self.scenario_key == "the_hospital":
            return [
                {"name": "Dr. Rivas", "alive": True, "trust": 1, "desc": "a surgeon with steady hands and haunted eyes"},
                {"name": "Jenny", "alive": True, "trust": 1, "desc": "a teenager who hasn't spoken since the lights went out"},
                {"name": "Marcus", "alive": True, "trust": 1, "desc": "a security guard clutching a nearly-empty flashlight"},
            ]
        elif self.scenario_key == "the_woods":
            return [
                {"name": "Hale", "alive": True, "trust": 1, "desc": "the old ranger, one arm in a sling"},
                {"name": "Sophie", "alive": True, "trust": 1, "desc": "a hiker who stumbled in from the dark, shaking"},
                {"name": "Dev", "alive": True, "trust": 1, "desc": "a college kid with a hunting rifle and no experience"},
            ]
        else:
            return [
                {"name": "Colonel Voss", "alive": True, "trust": 1, "desc": "military, used to giving orders no one follows anymore"},
                {"name": "Lin", "alive": True, "trust": 1, "desc": "an engineer who knows every inch of this bunker"},
                {"name": "Petra", "alive": True, "trust": 1, "desc": "a civilian who keeps reciting poetry under her breath"},
            ]

    def _init_inventory(self):
        base = ["a flickering candle lantern", "a worn backpack"]
        if self.char["background"] == "paramedic":
            base.append("a basic first aid kit")
        elif self.char["background"] == "mechanic":
            base.append("a heavy wrench")
        elif self.char["background"] == "soldier":
            base.append("a combat knife")
        elif self.char["background"] == "priest":
            base.append("a book of psalms")
        elif self.char["background"] == "teacher":
            base.append("a notebook and pen")
        return base

    def living_npcs(self):
        return [n for n in self.npcs if n["alive"]]

    def lose_candle(self, reason=""):
        self.candles -= 1
        if reason:
            slow_print(reason)
        print(f"  ** A candle goes out. **")
        candle_display(self.candles)
        dramatic_pause()
        if self.candles <= 0:
            self.the_end()
            return True
        return False

    def attempt(self, desc, difficulty=1, bonus=0):
        """Make a dice check. Returns True on success."""
        pool = max(1, self.char["dice_pool"] + bonus)
        slow_print(f'You attempt: {desc}')
        print(f"  (Rolling {pool} dice, need {difficulty} success(es))")
        dramatic_pause(0.8)
        successes = show_roll(pool)
        if successes >= difficulty:
            slow_print("Success.")
            return True
        else:
            # Burn a hope die for reroll?
            if self.char["hope_dice"] > 0:
                print(f"  You have {self.char['hope_dice']} hope die/dice left.")
                c = prompt_choice(["Burn a hope die to reroll", "Accept the failure"])
                if c == 0:
                    self.char["hope_dice"] -= 1
                    slow_print("You dig deep, finding a last reserve of will...")
                    successes2 = show_roll(pool)
                    if successes2 >= difficulty:
                        slow_print("Against the odds, you succeed.")
                        return True
                    else:
                        slow_print("Even hope was not enough.")
            slow_print("You fail.")
            return False

    def narrate(self, text):
        slow_print(text)

    def the_end(self):
        """The final scene when all candles are out."""
        self.darkened = True
        clear()
        print()
        print()
        dramatic_pause(2)
        slow_print("The last candle goes out.", delay=0.06)
        dramatic_pause(2)
        slow_print("The darkness is total. Absolute. Alive.", delay=0.05)
        dramatic_pause(2)
        slow_print("You feel Them now. Not as fear. As certainty.", delay=0.05)
        dramatic_pause(1)

        # Moment of truth
        divider()
        slow_print(f'But before the end, you remember your words:', delay=0.04)
        slow_print(f'  "{self.char["moment"]}"', delay=0.06)
        dramatic_pause(2)

        print()
        slow_print("How do you face the end?")
        endings = [
            "You stand tall and face the dark, unafraid.",
            "You reach for the person beside you and hold on.",
            "You scream defiance into the nothing.",
            "You close your eyes and remember the light.",
        ]
        e = prompt_choice(endings)

        clear()
        dramatic_pause(2)
        ending_narrations = [
            f'{self.char["name"]} stood in the dark, and did not flinch. '
            f'They came, as They always do. But for one moment, the darkness hesitated.',
            f'{self.char["name"]} reached out, and felt a hand reach back. '
            f'In the end, they were not alone. That had to be enough.',
            f'{self.char["name"]}\'s voice echoed through the black. '
            f'It was swallowed, of course. But it was heard first.',
            f'{self.char["name"]} closed their eyes, and behind the lids, '
            f'there was still light. Memory of sun on water. Warmth on skin. '
            f'They held it, even as everything else was taken.',
        ]
        slow_print(ending_narrations[e], delay=0.05)
        dramatic_pause(2)

        divider()
        slow_print("These things are true:", delay=0.06)
        slow_print("  The world is dark.", delay=0.06)
        slow_print(f"  {self.char['name']} is dead.", delay=0.06)

        survivors = [n["name"] for n in self.living_npcs()]
        if survivors:
            slow_print(f"  But perhaps {', '.join(survivors)} lived a little longer.", delay=0.05)
        else:
            slow_print("  No one else survived.", delay=0.05)

        print()
        slow_print("  And for a while, there were candles.", delay=0.07)
        print()
        divider()
        print()
        slow_print("G A M E   O V E R", delay=0.1)
        print()

    def run(self):
        clear()
        print("=" * WIDTH)
        slow_print(f'  {self.scenario["name"].upper()}', delay=0.06)
        print("=" * WIDTH)
        candle_display(self.candles)
        slow_print(self.scenario["intro"])
        divider()

        npc_str = ", ".join(f'{n["name"]} ({n["desc"]})' for n in self.npcs)
        slow_print(f"With you: {npc_str}.")
        print()
        slow_print(f"You carry: {', '.join(self.inventory)}.")
        prompt_enter()

        # Run scenes until candles are gone
        scene_methods = [
            self.scene_1_the_threshold,
            self.scene_2_the_descent,
            self.scene_3_the_encounter,
            self.scene_4_the_betrayal,
            self.scene_5_the_desperate_hour,
            self.scene_6_the_reckoning,
        ]

        for scene_fn in scene_methods:
            if self.darkened:
                break
            scene_fn()

        if not self.darkened:
            # If they somehow survived all scenes, the end comes anyway
            self.narrate("But in the end, it was never a question of if. Only when.")
            while self.candles > 0:
                if self.lose_candle("Another flame falters..."):
                    break

    # --- SCENES ---

    def scene_1_the_threshold(self):
        clear()
        self.scene = 1
        print(f"  SCENE 1: THE THRESHOLD  |  Candles: {self.candles}/10")
        divider()
        dramatic_pause()

        if self.scenario_key == "the_hospital":
            self.narrate(
                "The stairwell door is jammed. Beyond it, the second floor - "
                "the only way down to the ground level exit. Marcus presses his ear "
                "to the metal and shakes his head slowly."
            )
            self.narrate('"I hear them in there," he whispers. "At least two."')
            self.narrate("Dr. Rivas holds up a bottle of rubbing alcohol. "
                         '"We could make a distraction. Burn something on the far side."')
            self.narrate("Jenny silently points at the ceiling tiles. An air duct.")

            c = prompt_choice([
                "Force the door and move fast - speed is survival.",
                "Use Dr. Rivas's distraction - set a fire to draw Them away.",
                "Follow Jenny's idea - climb through the air ducts.",
                "Search this floor for another way down.",
            ])
        elif self.scenario_key == "the_woods":
            self.narrate(
                "The truck is thirty yards from the station door. Thirty yards of open ground "
                "under a sky with no stars. Hale tosses you the keys with his good arm."
            )
            self.narrate('"Engine might need a minute to turn over," he says. "She\'s old."')
            self.narrate("Sophie is staring at the tree line. 'They're watching,' she says. "
                         "'I can feel them.'")
            self.narrate("Dev racks the bolt on his rifle. The sound is too loud in the quiet.")

            c = prompt_choice([
                "Sprint for the truck - everyone moves now.",
                "Send Dev ahead to cover while you bring the group slowly.",
                "Circle around the back of the station to approach from a different angle.",
                "Wait and watch. Study Their pattern before moving.",
            ])
        else:  # bunker
            self.narrate(
                "The corridor to Level 2 stretches ahead, emergency lights dead. "
                "Your lantern cuts a small circle of gold in the black. "
                "Colonel Voss checks his watch out of habit."
            )
            self.narrate('"The air recycler has maybe four hours," Lin says, matter-of-fact. '
                         '"We move or we suffocate."')
            self.narrate("Petra whispers: 'Do not go gentle into that good night...'")
            self.narrate("There's a maintenance shaft to the left. Narrower, but it bypasses "
                         "the main corridor.")

            c = prompt_choice([
                "Take the main corridor. Stay together, stay alert.",
                "Use the maintenance shaft. Tight, but less exposed.",
                "Split up - half through each route, meet at the Level 2 junction.",
                "Send Lin ahead to scout. She knows the layout.",
            ])

        # Resolve scene 1
        if c == 0:  # bold/direct
            self.narrate("No hesitation. You choose the direct path.")
            if self.attempt("Push through quickly", difficulty=1):
                self.narrate("Adrenaline carries you. You move fast, and for now, fast is enough.")
                self.flags["scene1"] = "bold_success"
            else:
                self.narrate("Too fast. Too loud. They hear you.")
                if self.lose_candle("Something crashes in the dark. A light shatters."):
                    return
                self.flags["scene1"] = "bold_fail"
        elif c == 1:  # tactical
            self.narrate("The careful approach. Military thinking in a world past military solutions.")
            if self.attempt("Execute the plan", difficulty=1):
                self.narrate("The plan works. For now.")
                self.flags["scene1"] = "tactical_success"
            else:
                npc = self.living_npcs()[0] if self.living_npcs() else None
                if npc:
                    self.narrate(f'{npc["name"]} stumbles. There\'s a sound. A wrong sound.')
                if self.lose_candle("In the confusion, a candle is knocked over and dies."):
                    return
                self.flags["scene1"] = "tactical_fail"
        elif c == 2:  # alternate route
            self.narrate("The side path. The road less traveled. There might be a reason no one takes it.")
            if self.attempt("Navigate the alternate route", difficulty=1):
                self.narrate("Tight. Claustrophobic. But it works.")
                self.flags["scene1"] = "alt_success"
                self.inventory.append("a rusted pipe (weapon)")
            else:
                self.narrate("You get turned around in the dark. Precious time lost.")
                if self.lose_candle("A candle gutters and dies in a draft from nowhere."):
                    return
                self.flags["scene1"] = "alt_fail"
        else:  # cautious/wait
            self.narrate("Patience. Observation. The luxury of those who still have time.")
            if self.char["virtue"] == "cunning":
                self.narrate("Your sharp mind picks up on something others miss.")
                self.flags["scene1"] = "cautious_insight"
            else:
                self.narrate("You wait. And waiting costs.")
                if self.lose_candle("Time passes. A candle burns low and dies while you deliberate."):
                    return
                self.flags["scene1"] = "cautious"

        prompt_enter()

    def scene_2_the_descent(self):
        clear()
        self.scene = 2
        print(f"  SCENE 2: THE DESCENT  |  Candles: {self.candles}/10")
        divider()
        dramatic_pause()

        self.narrate(
            "You've made it past the first obstacle. But the dark isn't just around you - "
            "it's ahead of you, behind you, above you. It has weight."
        )

        # NPC interaction scene
        npc = self.living_npcs()[0] if self.living_npcs() else None
        if npc:
            self.narrate(f'{npc["name"]} pulls you aside. Their voice is barely a breath.')

            if self.scenario_key == "the_hospital":
                self.narrate(f'"I need to tell you something," {npc["name"]} says. '
                             '"There were patients in the ICU when it started. I... sealed the ward. '
                             'They were still alive."')
            elif self.scenario_key == "the_woods":
                self.narrate(f'"I saw something before I got here," {npc["name"]} says. '
                             '"On the fire road. A car, doors open, engine still running. '
                             'But the people inside were... sitting perfectly still. Smiling."')
            else:
                self.narrate(f'"There\'s something I haven\'t told anyone," {npc["name"]} says. '
                             '"There\'s a second exit. An old one, from the original blueprints. '
                             'But it goes deeper first. Much deeper."')

            c = prompt_choice([
                f"\"We all have things we carry. I don't judge you.\" (Comfort {npc['name']})",
                "\"Why are you telling me this now?\" (Press for more)",
                "\"That doesn't matter anymore. Focus on surviving.\" (Dismiss it)",
                "Say nothing. Just listen.",
            ])

            if c == 0:
                npc["trust"] += 1
                self.narrate(f'{npc["name"]} exhales. Something loosens in their shoulders.')
                self.narrate('"Thank you," they whisper.')
                self.flags["npc_bond"] = npc["name"]
            elif c == 1:
                self.narrate(f'{npc["name"]} hesitates, then reveals more...')
                if self.scenario_key == "the_bunker":
                    self.narrate('"The deeper exit... it was sealed for a reason. '
                                 'Something was found down there in the 60s. '
                                 'Something that was already here before us."')
                    self.flags["deep_knowledge"] = True
                else:
                    self.narrate("The details are worse than you expected. But knowledge is power.")
                    self.flags["extra_info"] = True
            elif c == 2:
                npc["trust"] -= 1
                self.narrate(f'{npc["name"]}\'s face closes off. A wall goes up.')
                self.narrate("Maybe you're right. Or maybe you just lost an ally.")
            else:
                npc["trust"] += 1
                self.narrate("Sometimes silence is the kindest answer.")
                self.narrate(f'{npc["name"]} seems grateful you didn\'t push.')

        # Environmental challenge
        self.narrate("Then - a sound. Wrong. Close.")
        self.narrate("Something is in the space ahead. You can't see it, but you can "
                     "feel the air change. Thicker. Colder.")

        c = prompt_choice([
            "Douse the light and go silent. Wait for it to pass.",
            "Keep the light up and move through. Show no fear.",
            "Find something to throw - create a distraction elsewhere.",
        ])

        if c == 0:
            self.narrate("Darkness. Total. You become part of it.")
            self.narrate("Seconds stretch into lifetimes. You hear breathing that isn't yours.")
            if self.attempt("Stay perfectly still", difficulty=1, bonus=1 if self.char["virtue"] == "courage" else 0):
                self.narrate("It passes. Whatever it was, it didn't find you. This time.")
            else:
                self.narrate("Someone whimpers. The breathing stops. Then moves toward the sound.")
                npc2 = self.living_npcs()[-1] if len(self.living_npcs()) > 1 else None
                if npc2:
                    self.narrate(f'A scream - cut short. {npc2["name"]} is gone.')
                    npc2["alive"] = False
                if self.lose_candle("In the chaos, a candle is crushed underfoot."):
                    return
        elif c == 1:
            self.narrate("You hold the light like a weapon. It pushes the shadow back.")
            if self.attempt("Press forward through the presence", difficulty=2):
                self.narrate("It recoils. The light hurts it. You buy passage with flame.")
            else:
                self.narrate("The light flickers - and in the flicker, you see something "
                             "you wish you hadn't. A shape. Too many limbs. Too many mouths.")
                if self.lose_candle("The light dims. A candle surrenders."):
                    return
                if self.lose_candle("And then another."):
                    return
        else:
            self.narrate("You hurl something into the dark. The clatter echoes.")
            if self.attempt("Misdirect the creature", difficulty=1):
                self.narrate("It works. You hear it move away, following the noise.")
            else:
                self.narrate("The sound draws more of Them, not fewer. Wrong call.")
                if self.lose_candle("The temperature drops. A flame dies."):
                    return

        prompt_enter()

    def scene_3_the_encounter(self):
        clear()
        self.scene = 3
        print(f"  SCENE 3: THE ENCOUNTER  |  Candles: {self.candles}/10")
        divider()
        dramatic_pause()

        self.char["dice_pool"] = max(2, self.char["dice_pool"] - 1)  # things get harder

        self.narrate("You find a room. A pocket of almost-safety. The group catches its breath.")

        # Discovery
        if self.scenario_key == "the_hospital":
            self.narrate("It was a break room once. There's a vending machine, smashed open. "
                         "A radio on the counter, hissing static. And on the wall, "
                         "someone has written in marker: 'THEY WERE PEOPLE ONCE.'")
        elif self.scenario_key == "the_woods":
            self.narrate("An old hunter's blind, built into the hillside. Canned food. A map. "
                         "And scratched into the wooden wall: tally marks. Hundreds of them. "
                         "Someone was counting the days before you.")
        else:
            self.narrate("A control room. Dead screens. One still flickers with a security feed - "
                         "a corridor below. Something is standing in it. Perfectly still. "
                         "Then the screen dies too.")

        self.narrate("This is a moment to breathe. To think. To decide.")
        self.narrate(f"Your vice weighs on you. The {self.char['vice']} is close to the surface.")

        # Vice check
        c = prompt_choice([
            f"Acknowledge the {self.char['vice']}. Let it in, then let it pass.",
            f"Fight it down. You are more than your {self.char['vice']}.",
            f"Let the {self.char['vice']} fuel you. Use it as a weapon.",
        ])

        if c == 0:
            self.narrate("You sit with it. The feeling is enormous. But it doesn't consume you.")
            self.narrate("There is wisdom in acceptance.")
            self.char["hope_dice"] = min(self.char["hope_dice"] + 1, 3)
            slow_print(f"  [+1 Hope die. You have {self.char['hope_dice']} hope dice.]")
        elif c == 1:
            self.narrate("You clench your jaw and push it down. It costs you.")
            if self.attempt("Master your own darkness", difficulty=1):
                self.narrate("You hold. Barely. But you hold.")
            else:
                self.narrate(f"The {self.char['vice']} breaks through, just for a moment.")
                self.narrate("You say something. Do something. A living NPC flinches.")
                for n in self.living_npcs():
                    n["trust"] -= 1
        else:
            self.narrate(f"The {self.char['vice']} surges through you like electricity. "
                         "Dangerous. Powerful.")
            self.char["dice_pool"] += 1
            slow_print("  [+1 to your dice pool. But at what cost?]")
            self.flags["vice_embraced"] = True

        dramatic_pause()

        # Encounter with another survivor or something stranger
        self.narrate("Then the radio crackles. Or what you thought was static becomes a voice.")
        self.narrate('"...can anyone hear... there are others... the light... '
                     'the light is not what you think it..."')
        self.narrate("The voice cuts out.")

        c = prompt_choice([
            "Try to respond. Someone is out there.",
            "Listen carefully. Don't transmit - it might give away your position.",
            "Ignore it. Trust nothing you can't see.",
            "Smash the radio. It could be a trap. They might use sound to hunt.",
        ])

        if c == 0:
            self.narrate('You key the mic. "We hear you. Where are you?"')
            self.narrate("Static. Then: '...below... we are below... don't trust the...'")
            self.narrate("The voice becomes a sound no human throat should make. Then silence.")
            if self.lose_candle("A candle near the radio sputters and dies as if blown out by the sound."):
                return
            self.flags["radio_contact"] = True
        elif c == 1:
            self.narrate("You press your ear close. Between the static, you catch fragments.")
            self.narrate('"...the dark is not empty... They are not hunting, They are herding...'
                         ' toward the..."')
            self.narrate("The signal dies. But you learned something terrible.")
            self.flags["herding_knowledge"] = True
        elif c == 2:
            self.narrate("You turn away. In the dark, trust is a luxury you can't afford.")
        else:
            self.narrate("The radio breaks under your hands. The group stares at you.")
            self.narrate("Was that wisdom or paranoia? Even you're not sure.")
            for n in self.living_npcs():
                n["trust"] -= 1

        prompt_enter()

    def scene_4_the_betrayal(self):
        clear()
        self.scene = 4
        print(f"  SCENE 4: THE BETRAYAL  |  Candles: {self.candles}/10")
        divider()
        dramatic_pause()

        # Mandatory candle loss - the game tightens
        if self.lose_candle("A candle burns to nothing. Just wax and memory."):
            return

        self.char["dice_pool"] = max(2, self.char["dice_pool"] - 1)

        living = self.living_npcs()

        if len(living) >= 2:
            betrayer = min(living, key=lambda n: n["trust"])
            other = [n for n in living if n != betrayer][0]

            self.narrate(f"It happens fast. {betrayer['name']} grabs the lantern and backs away.")
            self.narrate(f'"I\'m sorry," they say. And you can see they mean it. '
                         f'"But I\'m not dying here. Not for you. Not for any of you."')
            self.narrate(f'{other["name"]} reaches for them. "{betrayer["name"]}, don\'t--"')

            c = prompt_choice([
                f"\"Give me the lantern, {betrayer['name']}. We survive together or not at all.\"",
                f"Let them go. You can't save everyone.",
                f"Tackle {betrayer['name']}. You need that light.",
                f"Appeal to what you know about them. Find the human under the fear.",
            ])

            if c == 0:
                self.narrate("You hold out your hand. Your voice is steady. Your hand is not.")
                if self.attempt(f"Convince {betrayer['name']} to stay", difficulty=1,
                               bonus=1 if self.char["virtue"] == "loyalty" else 0):
                    self.narrate(f'{betrayer["name"]}\'s face crumbles. They hand back the lantern.')
                    self.narrate('"I\'m sorry. I\'m so sorry."')
                    betrayer["trust"] += 2
                else:
                    self.narrate(f'{betrayer["name"]} turns and runs into the dark with your light.')
                    self.narrate("You hear footsteps. Then you hear them stop. Then you hear screaming.")
                    betrayer["alive"] = False
                    if self.lose_candle("The stolen lantern goes dark somewhere in the distance."):
                        return
            elif c == 1:
                self.narrate(f"You watch {betrayer['name']} go. The light bobs, shrinks, vanishes.")
                betrayer["alive"] = False
                self.narrate("You never hear the scream. That might be worse.")
                if self.lose_candle("One less light in the world."):
                    return
            elif c == 2:
                self.narrate("Violence. The last resort that comes too easily in the dark.")
                if self.attempt("Restrain them", difficulty=1,
                               bonus=1 if self.char["background"] == "soldier" else 0):
                    self.narrate("You get the lantern back. But the look in their eyes... "
                                 "they'll never forgive you.")
                    betrayer["trust"] = -2
                else:
                    self.narrate("They're stronger than you expected. Desperate people are.")
                    self.narrate(f"In the struggle, {betrayer['name']} pushes past you and runs.")
                    betrayer["alive"] = False
                    if self.lose_candle():
                        return
            else:
                bonus = 2 if self.flags.get("npc_bond") == betrayer["name"] else 0
                if bonus:
                    self.narrate(f"You remember the conversation. The trust built in the dark.")
                self.narrate(f'You speak to the person, not the fear.')
                if self.attempt("Reach them", difficulty=1, bonus=bonus):
                    self.narrate(f'{betrayer["name"]} breaks. Tears in the candlelight.')
                    self.narrate("They stay. Shaking. But they stay.")
                    betrayer["trust"] += 3
                    self.flags["redeemed"] = betrayer["name"]
                else:
                    self.narrate("The fear is bigger than the person. They run.")
                    betrayer["alive"] = False
                    if self.lose_candle():
                        return
        else:
            self.narrate("It's just you now. The others are gone - dead, or fled into the dark. "
                         "Same thing, probably.")
            self.narrate("Alone, the dark feels different. More honest.")
            self.narrate("You hear your own breathing. You hear your own heartbeat. "
                         "And behind both, something else. Listening.")

        prompt_enter()

    def scene_5_the_desperate_hour(self):
        clear()
        self.scene = 5
        print(f"  SCENE 5: THE DESPERATE HOUR  |  Candles: {self.candles}/10")
        divider()
        dramatic_pause()

        # Another candle loss
        if self.lose_candle("Time devours another flame."):
            return

        self.narrate("You're close now. The exit. The goal. Salvation or its imitation.")

        if self.scenario_key == "the_hospital":
            self.narrate("You can see the ground floor lobby through a cracked fire door. "
                         "Beyond the shattered glass front, the street. Twelve blocks to the harbor. "
                         "But the lobby is not empty.")
            self.narrate("They are there. Three of Them. Standing in the dark like monuments. "
                         "They don't move. They don't need to. They're between you and the door.")
        elif self.scenario_key == "the_woods":
            self.narrate("The truck. Right there. But the trees have gotten closer somehow. "
                         "The clearing has shrunk. And between you and the truck, the ground is "
                         "covered in something pale. It takes you a moment to realize they're bones. "
                         "Animal bones. Hundreds of them. Arranged in a circle.")
        else:
            self.narrate("The stairs to Level 1. The last stretch. But the door is welded shut - "
                         "from the outside. Someone sealed this level on purpose. "
                         "Lin touches the weld marks. 'These are old,' she whispers. "
                         "'Decades old.'")

        self.narrate("This is the hard part. There was always going to be a hard part.")

        # The herding knowledge payoff
        if self.flags.get("herding_knowledge"):
            self.narrate("You remember the radio: 'They are not hunting. They are herding.' "
                         "Herding you HERE. This was always the destination.")
            c = prompt_choice([
                "Change the plan. Go a different way, even into the unknown.",
                "Spring the trap on your terms. They expect sheep, not a wolf.",
                "Accept it. Walk into their design, but with eyes open.",
            ])
        else:
            c = prompt_choice([
                "Find a way around. There must be another path.",
                "Go through. Fast and violent and all at once.",
                "Create the biggest distraction you can. Sacrifice something to gain passage.",
            ])

        living = self.living_npcs()

        if c == 0:
            self.narrate("The long way around. Every minute is a candle burning shorter.")
            if self.attempt("Find another way", difficulty=2):
                self.narrate("There - a gap. A crack. A forgotten door. You squeeze through.")
                self.flags["alternate_exit"] = True
            else:
                self.narrate("Dead end. Dead end. Dead end. The building is a maze with no exit.")
                if self.lose_candle("Panic eats light."):
                    return
                if self.lose_candle("Despair eats more."):
                    return
        elif c == 1:
            self.narrate("All or nothing. The charge. The final rush.")
            bonus = 1 if self.char["background"] == "soldier" else 0
            if self.flags.get("vice_embraced"):
                bonus += 1
                self.narrate(f"The {self.char['vice']} surges. You let it drive you.")
            if self.attempt("Break through", difficulty=2, bonus=bonus):
                self.narrate("You crash through like a wave. Behind you, the dark collapses "
                             "into the space you just left. But you're through.")
            else:
                self.narrate("They stop you. Not with force. With presence. "
                             "The dark becomes a wall you cannot breach.")
                if living:
                    dead_npc = living[-1]
                    self.narrate(f'{dead_npc["name"]} throws themselves at the shadow. '
                                 f'"GO!" they scream.')
                    dead_npc["alive"] = False
                    self.narrate("Their sacrifice buys you a heartbeat. You use it.")
                if self.lose_candle():
                    return
        else:
            self.narrate("Sacrifice. The currency of the dark.")
            sacrifice_options = ["Your lantern - throw it as a diversion"]
            if "a rusted pipe (weapon)" in self.inventory:
                sacrifice_options.append("The pipe - make noise to draw them away")
            if living:
                sacrifice_options.append(f"Ask {living[0]['name']} to draw them off (they may not return)")
            sacrifice_options.append("Your own blood - They are drawn to it")

            s = prompt_choice(sacrifice_options)
            if s == 0:
                self.narrate("You hurl the lantern. It arcs, flame trailing, and crashes in the far corner.")
                self.narrate("They turn. All of Them. Drawn to the dying light like moths.")
                if self.lose_candle("The lantern shatters. The fire dies."):
                    return
                self.narrate("But you're past them before the light fades.")
            elif "pipe" in sacrifice_options[s] if s < len(sacrifice_options) else False:
                self.narrate("Metal on metal. The sound is enormous in the silence.")
                self.narrate("It works. They flow toward the noise like water.")
            elif s == len(sacrifice_options) - 1:
                self.narrate("You drag something sharp across your palm. The blood is warm.")
                self.narrate("You can feel Them react. Interest. Hunger. You fling your hand, "
                             "spattering drops into the dark corner.")
                self.narrate("They descend on the blood. You move.")
                self.char["dice_pool"] = max(1, self.char["dice_pool"] - 1)
                slow_print("  [Dice pool reduced. You're weakening.]")
            else:
                helper = living[0]
                self.narrate(f'You turn to {helper["name"]}. You don\'t even have to ask.')
                if helper["trust"] >= 2:
                    self.narrate(f'{helper["name"]} nods. "Go. Remember me."')
                    helper["alive"] = False
                else:
                    self.narrate(f'{helper["name"]} stares at you. "You\'re asking me to die."')
                    self.narrate("They go anyway. Because there's nothing else left.")
                    helper["alive"] = False
                if self.lose_candle("Another light goes out. This one had a name."):
                    return

        prompt_enter()

    def scene_6_the_reckoning(self):
        clear()
        self.scene = 6
        print(f"  SCENE 6: THE RECKONING  |  Candles: {self.candles}/10")
        divider()
        dramatic_pause()

        # Burn down candles for the finale
        while self.candles > 3:
            if self.lose_candle("The flames are dying. One by one. Faster now."):
                return

        self.narrate("You are so close. The exit. The outside. The harbor, the highway, "
                     "the surface - whatever your salvation looks like.")

        self.narrate(f"But {self.char['name']}, you know the truth now, don't you?")
        dramatic_pause()
        self.narrate("There is no safe place. There is no rescue. The dark is everywhere "
                     "and it is forever.")
        self.narrate("The only question that matters is: what do you do with your last light?")

        living = self.living_npcs()
        moment = self.char["moment"]

        self.narrate(f'You said: "{moment}"')
        self.narrate("Can you still do it?")

        choices = [
            f"Yes. Fulfill your moment of truth, no matter the cost.",
            f"Give your last light to {'the survivors' if living else 'the darkness'} - let someone else carry it.",
            f"Rage. Burn everything you have left in one blinding instant.",
        ]

        c = prompt_choice(choices)

        if c == 0:
            self.narrate(f'"{moment}"')
            self.narrate("You say it aloud. It becomes real. It becomes the only thing that's real.")
            if self.attempt("Achieve your moment of truth", difficulty=2,
                           bonus=2 if self.char["virtue"] == "hope" else 1):
                self.narrate("You do it. Against everything. Against the dark itself.")
                self.narrate("It costs everything you have. But it's done.")
                if living:
                    self.narrate(f"{', '.join(n['name'] for n in living)} - they have a chance now. "
                                 f"Because of you.")
                self.flags["moment_achieved"] = True
            else:
                self.narrate("You try. God, how you try. But the dark is bigger than one person.")
                self.narrate("It wasn't enough. But you tried. That has to count for something.")
        elif c == 1:
            if living:
                self.narrate(f"You press your last light into {living[0]['name']}'s hands.")
                self.narrate('"Run," you say. "Don\'t look back."')
                self.narrate("They run. You turn to face the dark alone.")
                self.flags["sacrifice"] = True
            else:
                self.narrate("There's no one left to give it to. Just you and the dark.")
                self.narrate("So you set it down. A single candle in an infinite night.")
                self.narrate("It's the smallest thing in the world. But it's still burning.")
        else:
            self.narrate("ENOUGH.")
            self.narrate(f"The {self.char['vice']}. The {self.char['virtue']}. "
                         "Everything you are compressed into a single burning moment.")
            self.narrate("You scream and the scream becomes light and the light becomes fire "
                         "and for one second - ONE SECOND - the darkness flinches.")
            if self.lose_candle():
                return

        dramatic_pause(2)

        # Final candles go out
        while self.candles > 0:
            if self.lose_candle("..."):
                return

        # If we somehow still haven't triggered the end
        if not self.darkened:
            self.the_end()


# --- Main Menu ---

def main():
    clear()
    print()
    print("=" * WIDTH)
    print()
    slow_print("       T E N   C A N D L E S", delay=0.07)
    slow_print("    A Tragic Horror Experience", delay=0.04)
    print()
    print("=" * WIDTH)
    print()
    slow_print("The world has been dark for ten days.")
    slow_print("They came with the darkness.")
    slow_print("You have ten candles.")
    slow_print("You will not survive.")
    slow_print("But maybe, in the end, your light meant something.")
    print()
    divider()
    print()
    print("  Choose your scenario:")
    print()

    scenarios = [
        "The Last Ward - A hospital overrun. Twelve blocks to the harbor.",
        "The Ranger Station - Deep woods. Three miles to the highway.",
        "The Underground - A bunker. Three levels to the surface.",
    ]
    s = prompt_choice(scenarios)
    scenario_key = ["the_hospital", "the_woods", "the_bunker"][s]

    char = create_character()

    clear()
    divider()
    slow_print(f"  Name: {char['name']}")
    slow_print(f"  Background: {char['background'].title()}")
    slow_print(f"  Virtue: {char['virtue'].title()}")
    slow_print(f"  Vice: {char['vice'].title()}")
    slow_print(f'  Moment: "{char["moment"]}"')
    divider()
    candle_display(10)
    slow_print("The candles are lit. The story begins.")
    slow_print("These things are true: The world is dark. And you are alive.")
    prompt_enter()

    gm = GameMaster(char, scenario_key)
    gm.run()

    print()
    c = prompt_choice(["Play again", "Quit"])
    if c == 0:
        main()
    else:
        print()
        slow_print("The dark remembers you.")
        print()


if __name__ == "__main__":
    main()

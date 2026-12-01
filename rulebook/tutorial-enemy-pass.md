# Tutorial (Floor 0) — Enemy Pass

**Status: PROPOSAL.** Written 2026-09-15 at the owner's instruction ("stat the three
brothers"); the **Incinedile added 2026-09-19** (T-9). Data:
`server/seeds/enemies-tutorial.js`. Gate:
`node seed-enemies.js --file ./seeds/enemies-tutorial.js --floor 0 --check`.

Companion to `tutorial-floor-review.md` (the review that found the gaps). This is the
roster itself.

---

## T-0 — Floor 0 is now a real floor

The doctrine gate ran F1–F9 only, so a tutorial roster could not be checked at all.
Floor 0 is added to `floor-bands.js` and `seed-enemies.js` with one deliberate
special case, and everything else falls out of the existing model:

| | F0 (tutorial) | F1 |
|---|---|---|
| level | **6** | 16 |
| trait points | **14** (creation) | 24 |
| torso | **5** | 7 |
| **mob HP** | **2** | 5 |
| elite / boss / super HP | **24 / 50 / 120** | 60 / 125 / 300 |
| **signature: mob / elite / boss / super** | **3 / 4 / 6 / 9** | 4 / 6 / 8 / 12 |

**The one special case, and its reason.** `forceAt(f) = 4 + f` bakes in two §21.6
prep steps — one added damage type, one assist — that a tutorial party has not
bought yet: no Forge, no coatings, no drilled assists, no band step. Strip those and
a floor-0 contestant is weapon class 2 and nothing else: **2 Force**. So
`forceAt(0) = 2`. ⭐ **The tutorial is the floor where you have no preparation. That
is what a tutorial IS** — the special case is the definition, not a fudge.

⭐ **Two confirmations that fell out rather than being arranged:**
- `floorState(0)` returns **level 6** — exactly where the live party is standing.
  The tutorial's place in the ladder was already in the generator; it was just never
  printed.
- The Incinedile's **50-HP Network is exactly 25 × 2** — the §21.2 boss centre for
  floor 0. The Compendium's "single HP bar (total 50)" and the sim's six-part 125
  were never in conflict; one is the network, the other the puppet.

⚠️ **Contract change.** `signature.floor: 0` used to mean *unset, skip me*. Floor 0
is a real gated floor now, so the unset sentinel moved to **absent / null / `''`**
(`models/Enemy.js`, the seeder, and the admin dropdown all match). Un-migrated
entries still skip; a tutorial entry is gated like any other.

---

## T-1 — The roster

Five entries — the house, and the thing at the end of it.

| Entry | Tier | Size | Budget | Signature |
|---|---|---|---|---|
| **Roach-dog** | mob | Small | **2** (exact) | 1 Bleed · `tick` |
| **Big Brother Roach** | elite | Medium | **24** (centre) | 4 Bleed · on-band |
| **Mid Brother Roach** | elite | Large | **32** | 4 Bleed · on-band |
| **Little Brother Roach** | elite | Small | **20** | 2 Bleed · `tick` |
| **Incinedile** | boss | Huge | **50** reachable (125 puppet) | 6 Crush · on-band |

⭐ **The budgets tell the story by themselves: 32 · 24 · 20.** Big to little, and
**the runt is under the elite line.** That is why he was thrown out, written into the
one number the doctrine gate actually checks.

---

## T-2 — ⭐ The curriculum nobody designed: all three brothers are answers to armor

The owner's playtest note is that basic resistance already stops mob damage cold —
*"most mobs will not be able to deal damage to the players due to the most basic of
resistances doing their job."* §12.6 resistance is a **flat subtraction**, so against
a mob's small number it is most or all of the hit.

Each brother breaks that a different way, and **none of it was designed to.** It fell
out of what the owner already said they are:

| | how it beats armor | the rule it teaches |
|---|---|---|
| **BIG** | the charged shot **PIERCES** — ignores typed resistance outright | armor is not a solution to everything |
| **MID** | the leap is **CRUSH** where his axes are **Bleed** | one resistance answers half of him |
| **LITTLE** | **the PRESS** merges three bites into ONE hit, so resistance subtracts **once** instead of three times | §21.8 — a mob is a positioning threat |

Little Bro's arithmetic, at the table: three roach-dogs at 1 Bleed each, against
armor 1. Pressed → `3 − 1 = 2`. Separate → `0 + 0 + 0 = 0`. **The press is the only
reason a roach-dog can hurt anybody, and the press only exists while he is alive.**

---

## T-3 — Roach-dog (mob · Small · 2)

**Signature: 1 Bleed, `tick`.** Bite ruled unchanged (owner, 2026-09-15: *"Roach-dog
damage won't be buffed. And the press is buffed to 3."*). It reads below the F0 mob
band of 3 legitimately — the number is chaff and the **Bleed tier** is what does the
work. Its band-sized hit exists; it is the press.

**What it teaches, in order:**
1. **§12.6 — armor SORTS.** One worn piece and a single bite does nothing at all.
2. **§12.6 again** — a Bleed tier on a part drops that part's resistance while it
   lasts. Twelve bites take your armor apart, and *then* the number matters.
3. **§21.8 THE PRESS** — three that can reach you merge into one 3-Force hit, capped
   at three, which is exactly one destroyed Small torso and cannot reach past it.

**At the table:** armor 0 → 3 through, a Small torso falls. Armor 1 → 2 through,
nothing's torso falls. ⭐ **One worn piece is the whole difference, in the room where
it happens.**

🔒 **HP 2 — RULED 2026-09-17.** The live sim roster had this at **1 HP**; doctrine at
floor 0 is **2**. The change is **invisible at the table** — a tutorial contestant swings
for 2 and kills it in one either way. All it stops is a **bare fist** one-shotting a
roach. ⭐ **The bite stays at 1**, so the roach-dog's whole threat remains the Bleed tier
and the press — the HP change touches how it dies, never what it does.

---

## T-4 — Big Brother Roach (elite · Medium · 24)

*The eldest. Manners, a stained suit worn like it is not stained, and a bow. He will
greet the party properly before he shoots any of them.*

| Part | HP | |
|---|---|---|
| Head | 3 | |
| **Thorax** | **8** | **resists Bleed 2** — layered cloth over shell, kept immaculate |
| Bow Arm | 4 | |
| Off Arm | 3 | |
| Legs | 6 | |
| | **24** | dead centre — ⭐ the disciplined one is exactly to spec |

**Weak to Burn (doubles)** — *the suit is cloth and he will not take it off, ever, for
any reason. It is the only thing anyone ever made for him.* ⭐ **The mannered one's
dignity is his weakness**, and nobody has to explain why.

**Signature 4 Bleed** (on-band). **Charged shot** is the windup: 1 Moment of draw,
then **8** — either **PIN** (Crushed T1, cannot move until freed) or **PIERCE**
(ignores the target's typed resistance entirely).

**WEAK SYSTEM — the dodge, and the fact that it is *one*.** Once per Moment,
automatically and free, he avoids **one** attack of his choosing. No roll.

⭐ **This is the tutorial's trap for its own lesson.** §5.7 combined attacks merge the
party's damage and *"count as ONE hit"* — precisely the shape he negates. A party
that has just learned to stack everything into one enormous swing hands him a free
cancel. **The biggest hit is not the best hit against something that can refuse one
hit.**

**Three removals, all discoverable in the room:**
- **Spend it.** Attack twice in a Moment; the first is eaten, the second is not.
- **Area.** §7.3 — area does not divide, and he cannot dodge the room.
- **The charged shot is the tell.** He commits a Moment to the draw, and a roach
  mid-draw is not a roach mid-dodge. ⭐ **His biggest attack and his punish window are
  the same Moment.**

The Bleed 2 is on the **Thorax only**. Head, arms and legs are bare shell — a party
that works that out takes the bow arm off him, which is the whole fight.

**Talk instead:** the one brother who will hear a formal request. Manners get manners.

**Drops:** the **BOW** (class 3, plain — no band step: ⭐ *you inherit his weapon, not
his number*, which is L-11 in one object) and **THE SUIT**. The suit is Little Bro's
work.

---

## T-5 — Mid Brother Roach (elite · Large · 32)

*Four arms, two axes, a permanent grin and no interest at all in why the party is
here. Wants the fight. Has wanted the fight all day.*

| Part | HP |
|---|---|
| Head | 3 |
| Thorax | 10 |
| **Axe Arm L** | **5** |
| **Axe Arm R** | **5** |
| **Grip Arms** | **4** |
| Legs | 5 |
| | **32** — above centre, which is right for the tank |

**Resists Crush 2** — *he has spent his entire life letting things hit him to find out
what happens. The shell over the thorax is scar on scar on scar, and he is proud of
it.*

**Weak to Poison (doubles)** — *four arms and one appetite. He is eating when the
party finds him and he does not check what.* ⭐ **The meal is on the table when they
arrive.** Poison it before you are seen and you fight a poisoned Mid Bro. Nothing in
the room says so; the room just contains a plate. **A discoverable win condition that
exists only because the owner put a meal in the room.**

**Signature 4 Bleed** (one axe, one swing). **The leap** is the windup: 1 Moment of
coil, then **8 CRUSH** — and §7.3 says **area does not divide**, so everyone in the
landing space takes the full 8.

**WEAK SYSTEM — the arms.** His damage is **in the arms, not in him** (§21.6 Body).
Destroy an Axe Arm and that axe is gone.
- Both Axe Arms down → a grappler with the Grip Arms and no edge.
- Grip Arms down → no leap-grab, no hold, no carrying anyone anywhere.

**The win condition is dismemberment, not a damage race** (§21.3). A party that goes
for the 10-HP thorax is fighting the longest version of this fight.

**Grapple goes both ways.** He is **Large**, so §13 lets a Medium contestant grapple
him — ⭐ **the tutorial teaches grappling on the one enemy that grapples back.**

**The doll.** He carries the doll Little Bro made him, in a Grip Arm. Threaten it and
he covers it — the Grip Arms' action spent, every time, and he will do it every time.
⭐ A musclehead with an exploitable soft spot, and the soft spot is his little
brother's handiwork.

**Talk instead:** he wants a fight, not a murder. Give him a good one and stop.

**Drops:** **TWO AXES** (class 3 each, plain) and **THE DOLL**.
⭐ **The doll is not loot. It is the key to the hatchery** — proof the brothers kept
his gift. A party that killed Mid Bro can carry it to the brother who made it.
**That is a door, and they will not know it is a door.**

---

## T-6 — Little Brother Roach (elite · Small · 20)

*The youngest, in the hatchery, with everything he has ever made. Kicked out for being
weak. Answered it by building a family. Hateful, conflicted, and not wrong about any
of it.*

| Part | HP |
|---|---|
| Head | 3 |
| Thorax | 5 |
| Whip Arm | 5 |
| Legs | 3 |
| **Brood-Sling** | **4** |
| | **20** — under the elite line, on purpose |

**Resistances: NONE. Weaknesses: NONE. Blank by design**, §21.3 rule 4, and for the
loudest reason in the tutorial: **he was thrown out for being weak.** That is the one
thing every character in this story agrees on. A resistance would contradict it; a
weakness would soften it. ⭐ **He has no mechanical edge whatsoever and he is the
hardest fight on the floor, because of what he BUILT.** Same shape as Foreman Bex and
The Hunt's Owner.

**Signature 2 Bleed, `tick`** (whip, range 7) — under band on purpose, because he is
not the damage.

🔴 **DRAG BACK (range 7) deals NOTHING and is the deadliest ability in the tutorial.**
It pulls a contestant into the pack, where the press is. ⭐ **He does not attack you.
He moves you to where the attack is.** That is §21.8's whole thesis as one ability.

**WEAK SYSTEM — the brood, not the body.** Everything dangerous runs through roaches:
- **Awaken Eggs** (1 Moment) summons 4.
- **He DIRECTS** — which is the only reason the press exists at all (§21.8: while a
  directing elite is alive and can *see* the target).
- **Seal Wound** — he eats a roach and heals. **The brood is ammunition AND medkit.**
- **Drag Back** — above.

**The Brood-Sling (4 HP) decides the fight.** The newest clutch, strapped to him,
*because he was thrown out once and will not leave them anywhere.* Destroy it and the
reserve for Awaken Eggs is gone and so is the emergency ration for Seal Wound.
⭐ It is also **the part they will not want to hit** once they understand what it is —
the same gesture as Mid Bro covering the doll. **Two brothers, one of them already
dead.**

**The egg clusters** in the room are the same weak system at room scale. Burning the
nursery is the efficient play and it is horrible, and nothing will stop them.

**AI — low-HP bias 3.0.** He picks off the weak; a wounded contestant weighs up to 4×.
⚠️ **Interaction nobody designed:** §12.6 now drops a conditioned part's resistance,
so **the AI hunts exactly the target today's armor rule softened.** Keep it. Know it
is there.

**The terrain is the fight (T-8).** Goop is hard terrain — passable, much slower. Safe
spots to hop between; **an island is a corridor made of terrain**, and a corridor two
abreast caps the press at two (§21.4). **Island size is the press dial.** There is a
rush window at him, and it closes.

**The sinker branches on what they did upstairs:**
- **Mid Bro alive** → Mid Bro leaps and smashes the platforms. He finally has a job in
  a room that is not his.
- **Mid Bro dead (this party)** → Little Bro **throws a roach** at the platform. ⭐ A
  thrown roach is one he did not press with and did not eat. **Sinking now competes
  with the press AND with the healing.**

Killing Mid Bro made this room easier one way and harder another, and **nothing
announces either.**

⚙️ **And the room's decision cashes out L-24:** rushing him before the window closes
means fewer roaches, which means **fewer levels**. ⭐ **The fastest route through the
tutorial's last room is also the poorest.** Neither rule knew about the other.

**Talk instead — and this is the one that matters.** He is conflicted, not resolved.
He made them the suit. He made the doll. They threw him out for being weak and he has
been proving otherwise ever since, to nobody. **A party carrying the doll, or the
suit, has physical evidence his brothers kept what he made them.**

**Drops:** the **WHIP** (class 3, plain, range 7).

### 🪱 AND THE FIVE PARASITES — his real carve, and the party cannot refuse it

🔒 **After the hatchery, no save and no roll: something crawls into skin or roboparts**
(XQUEZ/T's goes into the machine, which is worse). ⭐ **He made them the way he made the
suit and the doll** — thrown out for being weak, he answered by **making more family**,
and the party inherits his children. That is what makes them his §17.6 carve rather than
an invention.

**Five sealed specimens · one each.** ~~The Corporation's overlay prompts the party to
allocate them, because *five contestants arguing about who gets the lie-detector is a
scene*.~~ ⛔ **Withdrawn 2026-09-22 — allocation is emergent: what a contestant does to
theirs decides which it becomes** (Filipe feared his → Gravemoss). See
`growth-items-and-parasites.md` G-2 and `session-incinedile-maze.md` S-5. 🔴 **On a party of four the fifth
stays in the bag, sealed and alive** — a scene of its own, and a slot waiting.

| | gauges | the card says |
|---|---|---|
| 👁 **Dread-Eye** | DANGER | *A specimen jar, hatchery stock. Something pale and lidded. It is warm, and it is facing you.* |
| 🌿 **Falsewort** | SINCERITY | *A grey sprig with a fleshy root. Kept in brine. The leaves curl when anyone speaks near it.* |
| 🫱 **The Beggar** | WANT | *Small, thin, and already reaching. The jar is scratched from the inside.* |
| 🪱 **Ringworm** | AGE | *A coil of something banded like cut wood. You can count the bands. There are more than there should be.* |
| 🍂 **Gravemoss** | DEATH | *A wet grey mat that smells like turned earth. It is the only one of the five that is quiet.* |

⚠️ **PUBLIC READS ONLY** — the card shows only what anyone could see by looking at the
jar. The gauges and their stages are GM material (⛔ no eruption — tenants, not seeds, 2026-09-22): **`growth-items-and-parasites.md`
G-2/G-3**. Data: `server/seeds/items-parasites.js`.

⭐ **Gravemoss goes quiet in the hatchery** — nothing has died there yet — which is the
first honest thing any of them says.

---

## T-7 — Sizing the rooms (§21.7), with armor in

Recalibrated model, per `enemy-scaling.md` S-4: mobs are cleared in **parallel**
(bodies, not output); an elite is limited by **output**; and the **defender's armor**
subtracts flat, which is what sorts a mob from an elite.

| Room | Read |
|---|---|
| 12 roach-dogs, **no directing elite** | trivial at armor 1 — confirmed by playtest |
| 12 roach-dogs **with Little Bro directing** | the press turns the same 12 into a real room |
| **Big + Mid together** | the two-elite room, and the party *"struggled badly"* |
| **Little Bro + brood + goop** | the tutorial's hard room, and its danger is **terrain plus a director**, not a fat body |

⭐ §21.7's own finding holds here: **mobs are cheap; what costs is something still
alive at the end of the room.** Little Bro's 20-budget body is the smallest on the
floor and his room is the hardest on it.

---

## T-8 — Open calls

| # | Call |
|---|---|
| **1** | ✅ **CLOSED 2026-09-17 — roach-dog HP is 2, ruled.** |
| **2** | **Sim/app parity.** All five entries now live in this repo's `Enemy` collection; `Galactic-Prime-Time-Game/data/enemies.json` carries its own port (roach-dog, Little Brother, Incinedile) with sim-only fields — AI weights, hex geometry, ability pacing — that have no v1 equivalent and should stay there. Mid and Big Bro exist only here. ⚠️ The sim's Incinedile and this one are the **same creature in two vocabularies**; the sim's `fire_heals` / `fire_harms` pair is this entry's `mode: heal` body weakness and `mode: double` Network weakness. |
| **3** | ✅ **CLOSED 2026-09-17 — `War Hound` is NOT tutorial content.** Owner: *"War Hound is your invention. Good for F2 i think, irrelevant for tutorial or now in general."* ⚠️ **It is an agent-authored template, not owner canon** — my note calling it *"in the sim roster with no design record"* had the polarity backwards: there is no design record **because nobody designed it**. It is live in the game repo (`data/enemies.json` + the demo run's kennel-gauntlet branch) as sim scaffolding. **Parked for F2** (a desert pack-hunter with a real herder AI is a good fit) and **out of the tutorial**. |
| **4** | ✅ **CLOSED 2026-09-19 — the Incinedile is statted (T-9).** Puppet 125 / Network 50, the puppet warded at universal 6, fire healing the body and doubling on the Network. 🔴 **One structural call came with it and it is the owner's to keep or drop:** the doctrine gate now excludes a part warded above its floor's own Force from the part budget. It changed no existing verdict (THE MASKED 125→110, The Doorward 130→84, both still in band) and it is what lets a 125 puppet be a legal floor-0 boss. **Reversible in one function.** |
| ~~5~~ | ✅ **RULED 2026-09-22 — the party gets the brothers' loot, plus THREE STORE COUPONS EACH**, spent on whatever they like in the §19.3 store. ⭐ **Three coupons is a better instrument than a discount:** §19.3 already prices everything at 1–3 UT, so three coupons buys **three of anything** — which means the decision is *what*, never *whether*, and a contestant who wants one Basic thing (3 UT) is trading three Crude things for it. ⚙️ It also lands where it should: **the store closes at the Lounge unlock and the Incinedile is that unlock**, so this is the last shopping trip and it is deliberately generous. ⚠️ The coupons take the dearest line off the bill (§19.3), so **buy the expensive thing with a coupon, not the cheap one.** ~~Owner considered giving the brothers' weapons free plus an extra shop coupon on a peaceful resolution; the coupon is unpriced.~~ |

---

## T-9 — Incinedile (boss · Huge · **50** reachable, 125 puppet)

> **Statted 2026-09-19.** §21.3's method, in its order: **what it IS · how much it
> matters · what it has DONE** — and then the numbers, each carrying its reason.

**What it IS.** Not a reptile. A mycelium network that lives inside a reptile-shaped
puppet and wears it — reattaches its limbs, drives it, and vents pressure by
exploding. **Two organisms, one silhouette**, and the whole fight is the party
working out that the thing they are hitting is not the thing that is alive.

**How much it matters.** It is the graduation exam. It is not plot — nothing in Set 1
depends on it — but it is the gate on the **Lounge**, which is the entire economy.
It is also the first opponent in the campaign that **cannot be solved by hitting it.**

**What it has DONE.** It is the arena's reigning attraction and it has been for a
while. Everything about the room is built around it: the caged band, the trash cans,
the 41×60 floor.

### The parts

| Part | HP | |
|---|---|---|
| **Network** | **50** | ⭐ **the hole** — the only unwarded part |
| Head | 7 | warded |
| Right Hand | 8 | warded |
| Left Hand (Flamethrower Arm) | 30 | warded — **the tactical objective** |
| Right Leg · Left Leg | 15 · 15 | warded |
| **puppet total** | **125** | §21.2's boss centre for a *normal* floor |
| **reachable at F0** | **50** | §21.2's boss centre for a floor below F1 |

### ⭐⭐ §10.1 was invented here, before §10.1 existed

> Compendium §3.1: *"**Breach Path B:** deal **7+ damage in a single hit**."*

That **is** `universal: 6` — *"needs 7 Force to do anything"* — word for word. And the
rule §10.1 now enforces, that a universal resistance must name its **cause** and its
**removal**, was already satisfied by a document written months earlier:

- **cause** — the network holds the puppet's surface; damage to flesh it is not
  wearing reduces nothing. *"All damage pre-breach = zero HP loss, cosmetic only."*
- **removal A** — **Bleed T2** on any part opens a wound onto the network. This is why
  the puppet carries **no Bleed resistance anywhere**: the cheap path must stay open.
- **removal B** — **7+ Force in a single hit** punches through at that location.
  ⭐ §5.7's combined attacks *"merge and count as ONE hit"*, so **the party is the
  answer to a threshold.**
- **Both reset at every Pressure Valve.** The network retreats deeper and they start
  the discovery over — with less time.

⚠️ **A floor-0 contestant is 2 Force. An average party does literally nothing to the
puppet**, and is meant to find that out by trying. Same shape as an F1 party against
THE MASKED's Mask, and it is correct for the same reason.

### ⭐⭐ Fire is the whole puzzle in one object

| | |
|---|---|
| **Burn on the body** | **HEALS.** It is a fungus that vents pressure by exploding, and fire is pressure. The burning trash cans are its **supply line** — that is why they are in the room |
| **Burn on the Network** | **DOUBLES.** Mycelium burns |

🔒 **The same torch feeds the monster and kills the thing inside it. The only
difference is what you are pointing it at.** A party that concludes *"fire is bad
here"* has learned the wrong half of the lesson — and that is the intended first
conclusion. This is the exact case `weaknesses[].mode` was built for (a part
**overrides** the body for its own type; resistance adds, a weakness replaces).

### The rest of the block

- **Dissolution 4** on the body — *there is nobody home to unmake.* Mind 1: driven,
  not inhabited. It is also why mockery and Feint build nothing against it.
- **Bleed 99** on the Network — *a separate organism with no blood.* The puppet's
  flesh bleeds; that is breach path A. Bleeding the network is bleeding a mushroom.
- 🔒 **The Network takes FORCE but never TIERS** (§8.1, stated for a creature). No
  blood to bleed, no bones to crush, no lungs to suffocate, no mind to dissolve —
  **you cannot give a fungus a broken arm.** One sentence replaces seven immunity
  entries, and crushing **Force** still finishes it, which is what canon asks for.
- **Signature 6 Crush, on band** (F0 boss band is 6) — the **dash**, a line charge
  that knocks the target aside. 6 Force ends a fresh Medium torso of 5, which is what
  makes it a boss. The other two attacks ride as notes on it, the F1 Rack pattern:
  the **flamethrower** is a 10-hex cone for **3 Burn** (below band because the Burn
  *tier* is the work — and §7.3 means **area does not divide**, so it is 3 to every
  contestant in the arc), and the **Death Spin** is a three-beat windup ending in
  **11 Crush**, inside the windup cap of 2× band.
- **Crushed T2 on a part disables it**, both ways. ⭐ Disabling the **Left Hand
  permanently removes the flamethrower** — the one tactical objective in the room,
  and 30 HP of warded part to reach it.
- **Huge**, so §13 forbids a Medium contestant grappling back. The Death Spin
  grapples you and you cannot answer in kind; the escape is **Physique 6** in one
  Moment, or two Moments under it, which is too slow past the chew.

### The phase ladder — and the §3.1 off-by-one, fixed

| Phase | Network | |
|---|---|---|
| 1 · **Ignition** | **50–36** | flamethrower · dash · death spin |
| 2 · **Pressure Valve I** | **reaches 35** | 5-space radius · 2-Moment window · instant KO · **undodgable** · steam telegraph. **Breach resets** |
| 3 · **Frenzy** | **34–19** | cans pop on touch · dash bounces twice · grab range +1 |
| 4 · **Pressure Valve II** | **reaches 18** | 7-space radius · instant KO. **Network fully exposed** — no breach needed after this |
| 5 · **Rupture** | **17–0** | flamethrower tracks · dash bends once · spin merges to 2 Moments |
| 6 · **Pressure Valve III** | **reaches 0 — death** | **19-space radius · 5-Moment window · instant KILL** |

⚠️ **§3.1 listed Phase 1 as `50→36` and Phase 3 as `35→19`, so 35 sat in a band and
in a valve trigger at once.** Fixed here by writing the bands contiguously (36 / 35 /
19 / 18 / 0). Harmless at the table; it is now impossible to write it wrong, because
a test pins the six strings.

⭐ **Winning starts a footrace.** The death valve is undodgable with a 5-Moment
window — those five Moments are the reward for killing it fast enough to still have
legs.

### 🔴 The one structural call this needed

§21.2's budget asks **how much must be destroyed for the kill**. A part warded above
the floor's own Force is not that — an average contestant's swing does nothing there.
`FLOOR_MOB_HP` **is** the average contestant's Force for a floor (that is the whole
calibration), so the gate now excludes a part whose `universal ≥ that Force` from the
budget, and **prints both numbers** so a ward can never shrink a budget invisibly.

- Derived from two numbers the gate already had — **no new field**, nothing for an
  author to declare, and nothing to remember.
- ⚠️ It is a **calibration** check, so it asks about the *average* party. §10.1's
  mandatory `removal` still guarantees a prepared party has a path in — THE MASKED's
  Mask is 15 HP that Oathbreaker chews through. **The gate sizes the floor; it does
  not deny the path.**
- **It moved no existing verdict.** THE MASKED 125 → 110 (F1 band 62–250) · The
  Doorward 130 → 84 (F2 band 75–300). Both still pass.
- ⭐ **New check that fell out of it:** a creature whose parts are *all* warded above
  the floor's Force is now refused outright — that is not a small budget, it is **no
  path** (§21.3 rule 3: a boss may be impossible for the wrong build, never for every
  build).

### What it pays

**1 Silver box** (§17.6), its carve, and the **Lounge** — which is the real payment
and the end of the tutorial. **Spectacle** (§17.8): +25% on the swing, **doubled if
the killing blow is fire on the Network** after the party has spent the fight
watching fire heal it.

🎯 **GM: announce none of it.** Not the ward, not the two breach paths, and above all
not which half of the creature fire belongs to.

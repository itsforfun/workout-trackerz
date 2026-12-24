// ════════════════════════════════════════════
//  EXERCISE GUIDE: a drawn demo, muscles, how-to cues and mistakes for every exercise
// ════════════════════════════════════════════

// Each exercise maps to a movement (first matching rule wins; order matters, e.g. leg curl before curl).
const GUIDE_RULES = [
    [/calf/, 'calf'],
    [/plank|hollow/, 'plank'],
    [/swing/, 'swing'],
    [/upright row/, 'uprightRow'],
    [/bird dog|superman/, 'birdDog'],
    [/russian twist|landmine rotation/, 'woodchop'],
    [/sit-up|v-up/, 'crunch'],
    [/belt squat|bodyweight squat|jump squat|sissy squat|spanish squat|pistol|wall sit/, 'squat'],
    [/lying curl/, 'legcurl'],
    [/dead hang/, 'vpull'],
    [/plate pinch/, 'carry'],
    [/hamstring bridge/, 'bridge'],
    [/donkey kick|lateral band walk/, 'abduction'],
    [/jm press|tate press/, 'overheadTri'],
    [/seated barbell press|standing db press|z-press|kettlebell press/, 'vpress'],
    [/machine dip/, 'dip'],
    [/svend press|cable press\b|decline .*press\b/, 'press'],
    [/dips/, 'dip'],
    [/triceps kickback/, 'pressdown'],
    [/front raise/, 'frontRaise'],
    [/rear delt|reverse pec deck/, 'reverseFly'],
    [/shrug/, 'shrug'],
    [/adduction/, 'adduction'],
    [/rollout/, 'rollout'],
    [/woodchop/, 'woodchop'],
    [/cossack/, 'lunge'],
    [/nordic|glute-ham/, 'legcurl'],
    [/leg raise/, 'kneeraise'],
    [/good morning/, 'hinge'],
    [/push press/, 'vpress'],
    [/sumo squat/, 'squat'],
    [/leg press/, 'legpress'],
    [/split squat|lunge|bulgarian/, 'lunge'],
    [/lateral walk|monster walk|clamshell|fire hydrant/, 'abduction'],
    [/frog pump/, 'bridge'],
    [/pull-apart|y-t-w|y-raise/, 'reverseFly'],
    [/step-up/, 'stepup'],
    [/goblet/, 'squat'],
    [/squat/, 'squatBar'],
    [/hip thrust|glute bridge/, 'bridge'],
    [/kickback|abduction/, 'abduction'],
    [/rdl|romanian|deadlift|rack pull|pull-through/, 'hinge'],
    [/hyperextension|back extension/, 'backext'],
    [/single-leg extension|leg extension/, 'legext'],
    [/seated leg curl/, 'legcurlSeated'],
    [/leg curl/, 'legcurl'],
    [/lateral raise/, 'lateral'],
    [/face pull/, 'facepull'],
    [/fly/, 'fly'],
    [/pullover|straight-arm/, 'pullover'],
    [/pull-up|chin-up/, 'vpull'],
    [/pulldown/, 'pulldown'],
    [/row/, 'row'],
    [/overhead extension|overhead cable extension|overhead tri|skull/, 'overheadTri'],
    [/pressdown|tricep/, 'pressdown'],
    [/curl|arm isolation/, 'curl'],
    [/incline.*press|landmine/, 'incline'],
    [/overhead press|shoulder press|arnold/, 'vpress'],
    [/pike push-up|handstand/, 'vpress'],
    [/push-up/, 'pushup'],
    [/bench|chest press|db press/, 'press'],
    [/knee raise|reverse incline crunch|reverse crunch|toes-to-bar/, 'kneeraise'],
    [/crunch/, 'crunch'],
    [/pallof|anti-rotation/, 'pallof'],
    [/dead bug/, 'deadbug'],
    [/carry|hold/, 'carry'],
];

function guideMove(name) {
    const n = String(name || '').toLowerCase();
    const rule = GUIDE_RULES.find(([re]) => re.test(n));
    return rule ? rule[1] : null;
}

// What to feel and how to move. `content` lets a movement reuse another's text.
const GUIDE_TEXT = {
    squat: {
        muscles: [['Quads', 'Glutes'], ['Adductors', 'Core']],
        cues: ['Brace your core before you go down', 'Sit down between your heels, knees over your toes', 'Drive the floor away and stand tall'],
        avoid: ['Knees caving inward', 'Heels lifting or the back rounding at the bottom'],
    },
    hinge: {
        muscles: [['Hamstrings', 'Glutes'], ['Lower back', 'Upper back', 'Forearms']],
        cues: ['Push your hips back as if closing a door behind you', 'Keep the weight close to your legs', 'Stand up by squeezing your glutes, not by leaning back'],
        avoid: ['Rounding your back to reach lower', 'Bending the knees into a squat'],
    },
    bridge: {
        muscles: [['Glutes'], ['Hamstrings', 'Core']],
        cues: ['Chin tucked, ribs down', 'Drive through your heels', 'Squeeze your glutes and pause at the top'],
        avoid: ['Arching your lower back at the top', 'Feet too far from your hips'],
    },
    press: {
        muscles: [['Chest', 'Triceps'], ['Front delts']],
        cues: ['Shoulder blades squeezed together and down', 'Lower with control to the middle of your chest', 'Press up with wrists over elbows'],
        avoid: ['Elbows flared straight out to the sides', 'Bouncing the weight off your chest'],
    },
    pushup: {
        muscles: [['Chest', 'Triceps'], ['Front delts', 'Core']],
        cues: ['One straight line from head to heels', 'Hands just under your shoulders', 'Lower until your chest nearly touches the floor'],
        avoid: ['Hips sagging', 'Elbows flared wide'],
    },
    incline: {
        muscles: [['Upper chest', 'Front delts'], ['Triceps']],
        cues: ['Bench at about 30 degrees', 'Lower to your upper chest', 'Press up in line with your shoulders'],
        avoid: ['Bench so steep it becomes a shoulder press', 'Losing the shoulder-blade squeeze'],
    },
    vpress: {
        muscles: [['Front delts', 'Triceps'], ['Side delts', 'Upper chest']],
        cues: ['Squeeze your glutes and keep your ribs down', 'Press straight up, close to your face', 'Finish with your arms by your ears'],
        avoid: ['Leaning back and arching', 'Pressing forward instead of up'],
    },
    lateral: {
        muscles: [['Side delts'], ['Traps']],
        cues: ['Slight bend in the elbows', 'Lead with the elbows up to shoulder height', 'Lower slowly'],
        avoid: ['Swinging the weight up', 'Shrugging your shoulders to your ears'],
    },
    vpull: {
        muscles: [['Lats', 'Biceps'], ['Upper back', 'Forearms']],
        cues: ['Start from a full hang with active shoulders', 'Pull your elbows down to your ribs', 'Chin over the bar, then lower with control'],
        avoid: ['Kicking or swinging', 'Half reps that never straighten the arms'],
    },
    pulldown: {
        muscles: [['Lats', 'Biceps'], ['Upper back', 'Forearms']],
        cues: ['Thighs locked under the pad', 'Pull the bar to your upper chest, chest up', 'Let it rise slowly to a full stretch'],
        avoid: ['Leaning far back to move the weight', 'Pulling the bar behind your neck'],
    },
    row: {
        muscles: [['Upper back', 'Lats'], ['Biceps', 'Rear delts']],
        cues: ['Flat back, chest proud', 'Drive your elbows back and squeeze your shoulder blades', 'Lower until your arms are straight'],
        avoid: ['Jerking the weight with your lower back', 'Shrugging instead of pulling with the elbows'],
    },
    curl: {
        muscles: [['Biceps'], ['Forearms']],
        cues: ['Elbows pinned to your sides', 'Curl up without swinging', 'Lower all the way down slowly'],
        avoid: ['Swinging with your back', 'Elbows drifting forward'],
    },
    pressdown: {
        muscles: [['Triceps'], []],
        cues: ['Elbows fixed at your sides', 'Push down until your arms are straight', 'Control the way back up'],
        avoid: ['Elbows moving forward and back', 'Leaning over the weight'],
    },
    overheadTri: {
        muscles: [['Triceps'], []],
        cues: ['Elbows pointing up, close to your head', 'Lower behind your head for a deep stretch', 'Straighten your arms fully'],
        avoid: ['Elbows flaring wide', 'Arching your lower back'],
    },
    legext: {
        muscles: [['Quads'], []],
        cues: ['Back against the pad, knee in line with the machine pivot', 'Straighten fully and squeeze for a second', 'Lower slowly'],
        avoid: ['Kicking the weight up', 'Hips lifting off the seat'],
    },
    legcurl: {
        muscles: [['Hamstrings'], ['Calves']],
        cues: ['Hips pressed into the pad', 'Curl your heels toward your glutes', 'Lower slowly to a full stretch'],
        avoid: ['Hips rising off the pad', 'Dropping the weight on the way down'],
    },
    calf: {
        muscles: [['Calves'], []],
        cues: ['Full stretch at the bottom', 'Rise onto the balls of your feet', 'Pause at the top'],
        avoid: ['Bouncing through short reps', 'Bending the knees to help'],
    },
    lunge: {
        muscles: [['Quads', 'Glutes'], ['Adductors', 'Core']],
        cues: ['A stance long enough to keep the front shin fairly upright', 'Lower straight down until the back knee nearly touches the floor', 'Push through the front heel'],
        avoid: ['Front knee caving inward', 'Pushing off the back foot'],
    },
    stepup: {
        muscles: [['Quads', 'Glutes'], ['Calves']],
        cues: ['Whole foot on the box', 'Step up by pushing through the front heel', 'Lower over three seconds'],
        avoid: ['Pushing off the back foot', 'A box so high your hip drops below your knee'],
    },
    crunch: {
        muscles: [['Abs'], ['Obliques']],
        cues: ['Keep your hips still', 'Curl your ribs toward your hips', 'Breathe out as you crunch'],
        avoid: ['Pulling with your arms', 'Sitting back on your heels'],
    },
    kneeraise: {
        muscles: [['Abs', 'Hip flexors'], ['Forearms']],
        cues: ['Start still, with no swing', 'Curl your hips up, not just your knees', 'Lower slowly'],
        avoid: ['Swinging for momentum', 'Lifting the knees without curling the pelvis'],
    },
    pallof: {
        muscles: [['Core', 'Obliques'], ['Glutes']],
        cues: ['Stand side-on to the cable, feet hip-width', 'Press the handle straight out from your chest', 'Hold and resist the twist'],
        avoid: ['Letting your torso rotate', 'Standing so close there is no tension'],
    },
    plank: {
        muscles: [['Core'], ['Glutes', 'Front delts']],
        cues: ['Elbows under the shoulders', 'Squeeze the glutes and brace the stomach', 'Body in one line from head to heels'],
        avoid: ['Hips sagging or piking up', 'Holding your breath'],
    },
    swing: {
        muscles: [['Glutes', 'Hamstrings'], ['Core', 'Lower back', 'Forearms']],
        cues: ['Hike the bell back between the thighs', 'Snap the hips forward; the arms only guide it', 'Stand tall at the top, glutes squeezed'],
        avoid: ['Squatting the swing instead of hinging', 'Lifting with the arms or leaning back at the top'],
    },
    uprightRow: {
        muscles: [['Side delts', 'Traps'], ['Biceps']],
        cues: ['Hands about shoulder-width apart', 'Lead with the elbows, up to chest height', 'Lower under control'],
        avoid: ['Pulling higher than the shoulders if they pinch', 'Swinging the weight up'],
    },
    birdDog: {
        muscles: [['Core', 'Lower back'], ['Glutes', 'Rear delts']],
        cues: ['Hands under the shoulders, knees under the hips', 'Reach the opposite arm and leg long, hips level', 'Pause, then switch sides slowly'],
        avoid: ['Arching the lower back', 'Rotating the hips open'],
    },
    deadbug: {
        muscles: [['Core'], ['Hip flexors']],
        cues: ['Lower back pressed into the floor', 'Extend the opposite arm and leg slowly', 'Breathe out as you reach'],
        avoid: ['Lower back lifting off the floor', 'Rushing the reps'],
    },
    carry: {
        muscles: [['Core', 'Obliques', 'Forearms'], ['Traps', 'Glutes']],
        cues: ['Stand tall, shoulders level', 'Grip hard and walk with short, steady steps', 'Don\'t let the weight pull you sideways'],
        avoid: ['Leaning toward or away from the weight', 'Shrugging the loaded shoulder'],
    },
    backext: {
        muscles: [['Lower back', 'Glutes'], ['Hamstrings']],
        cues: ['Pad just below your hip bones', 'Lower with a long spine', 'Rise until your body is in a straight line'],
        avoid: ['Arching past straight at the top', 'Jerking up fast'],
    },
    abduction: {
        muscles: [['Glute medius'], ['Glutes']],
        cues: ['Stand tall, hips square', 'Move the leg out at about 45 degrees', 'Pause, then return slowly'],
        avoid: ['Leaning your torso to fake the range', 'Turning your toes up'],
    },
    fly: {
        muscles: [['Chest'], ['Front delts']],
        cues: ['Soft, fixed bend in the elbows', 'Sweep your hands up and together, like a hug', 'Return slowly to a stretch'],
        avoid: ['Bending the elbows into a press', 'Shoulders rolling forward'],
    },
    pullover: {
        muscles: [['Lats'], ['Triceps', 'Core']],
        cues: ['Arms long, elbows slightly bent', 'Sweep your hands down to your thighs', 'Squeeze your lats at the bottom'],
        avoid: ['Bending the elbows into a pushdown', 'Rounding your back'],
    },
    facepull: {
        muscles: [['Rear delts', 'Upper back'], ['Rotator cuff']],
        cues: ['Rope at face height', 'Pull toward your forehead, elbows high', 'Pull the rope apart at the end'],
        avoid: ['Elbows dropping into a row', 'Leaning back to move the weight'],
    },
    legpress: {
        muscles: [['Quads', 'Glutes'], ['Adductors']],
        cues: ['Lower back flat against the pad', 'Lower until your knees come toward your chest', 'Push through your whole foot without locking your knees'],
        avoid: ['Hips curling off the seat at the bottom', 'Snapping the knees straight at the top'],
    },
};
Object.assign(GUIDE_TEXT, {
    dip: {
        muscles: [['Chest', 'Triceps'], ['Front delts']],
        cues: ['Shoulders down, chest proud', 'Lower until your upper arms are about level with the floor', 'Press back up to straight arms'],
        avoid: ['Shoulders shrugging up to your ears', 'Going so deep the front of the shoulder hurts'],
    },
    frontRaise: {
        muscles: [['Front delts'], ['Upper chest']],
        cues: ['Slight bend in the elbows', 'Raise to eye height, no higher', 'Lower slowly'],
        avoid: ['Swinging with your hips', 'Arching your lower back'],
    },
    reverseFly: {
        muscles: [['Rear delts'], ['Upper back', 'Traps']],
        cues: ['Hinge forward or rest your chest on the pad', 'Sweep your arms out wide, leading with the elbows', 'Squeeze between the shoulder blades, then lower slowly'],
        avoid: ['Shrugging your shoulders', 'Swinging the weight up'],
    },
    shrug: {
        muscles: [['Traps'], ['Forearms']],
        cues: ['Stand tall, arms long', 'Lift your shoulders straight up toward your ears', 'Pause, then lower all the way'],
        avoid: ['Rolling your shoulders', 'Bending your elbows'],
    },
    adduction: {
        muscles: [['Adductors'], []],
        cues: ['Sit tall against the pad', 'Squeeze your knees together', 'Return slowly to a comfortable stretch'],
        avoid: ['Letting the weight slam back', 'Leaning forward to help'],
    },
    rollout: {
        muscles: [['Abs'], ['Obliques', 'Lats']],
        cues: ['Start kneeling, ribs down, hips tucked', 'Roll out slowly only as far as your back stays flat', 'Pull back with your abs, not your hips'],
        avoid: ['Lower back sagging', 'Rolling further than you can control'],
    },
    woodchop: {
        muscles: [['Obliques'], ['Abs', 'Side delts']],
        cues: ['Feet wide, arms long', 'Turn through your hips and torso, not just your arms', 'Control the way back'],
        avoid: ['Twisting only at the lower back', 'Yanking the handle'],
    },
});
GUIDE_TEXT.squatBar = GUIDE_TEXT.squat;
GUIDE_TEXT.legcurlSeated = GUIDE_TEXT.legcurl;

// ── Demos: a jointed bronze figure moving between two poses (side view facing right, or front view) ──
const SIDE_BASE = { h: [100, 40], s: [100, 58], e: [100, 84], w: [100, 108], p: [100, 110], k: [100, 146], a: [100, 182], t: [114, 184] };
const FRONT_BASE = {
    h: [100, 38], s1: [84, 58], s2: [116, 58], e1: [82, 84], e2: [118, 84], w1: [80, 108], w2: [120, 108],
    p1: [92, 110], p2: [108, 110], k1: [92, 146], k2: [108, 146], a1: [92, 182], a2: [108, 182],
};
// Each part: from joint, to joint, thickness at each end (drawn in this order, so the arm lies over the torso)
const SIDE_LIMBS = [['h', 's', 3.4, 4], ['a', 't', 3.4, 2.4], ['k', 'a', 5.4, 3], ['p', 'k', 8, 5.2], ['s', 'p', 9.6, 7.6], ['s', 'e', 5.4, 3.9], ['e', 'w', 4, 2.8]];
const BACK_LEG = [['a2', 't2', 3.4, 2.4], ['k2', 'a2', 5.4, 3], ['p', 'k2', 8, 5.2]];
const BACK_ARM = [['s', 'e2', 5.4, 3.9], ['e2', 'w2', 4, 2.8]];
const FRONT_LIMBS = [['h', 'n', 3.4, 4], ['k1', 'a1', 5.2, 3], ['k2', 'a2', 5.2, 3], ['p1', 'k1', 7.6, 5], ['p2', 'k2', 7.6, 5], ['n', 'pm', 12.5, 9], ['s1', 's2', 6.6, 6.6], ['p1', 'p2', 6.6, 6.6], ['s1', 'e1', 5.4, 3.9], ['e1', 'w1', 4, 2.8], ['s2', 'e2', 5.4, 3.9], ['e2', 'w2', 4, 2.8]];

// a / b: the two poses (joints that move); props: equipment drawn in gold or as faint scenery.
// legs: 2 draws the far leg (and far arm, when e2 / w2 are given).
// A point is a joint name, a fixed [x, y], or { j, d: [dx, dy] } (offset from a joint).
const GUIDE_DEMOS = {
    squat: { a: { e: [108, 82], w: [112, 62] },
        b: { p: [72, 140], k: [106, 148], s: [98, 95], h: [104, 78], e: [106, 120], w: [112, 100] },
        props: [{ type: 'db', at: 'w' }] },
    squatBar: { a: { e: [86, 72], w: [96, 56] },
        b: { p: [72, 140], k: [106, 148], s: [98, 95], h: [104, 78], e: [84, 109], w: [94, 93] },
        props: [{ type: 'plate', at: 'w' }] },
    hinge: { a: {},
        b: { p: [76, 112], k: [94, 146], s: [124, 88], h: [140, 82], e: [124, 114], w: [124, 138] },
        props: [{ type: 'plate', at: 'w' }] },
    bridge: { base: { h: [34, 140], s: [50, 146], a: [138, 182], t: [152, 184] },
        a: { p: [94, 174], k: [124, 152], e: [72, 160], w: [94, 170] },
        b: { p: [102, 146], k: [138, 146], e: [74, 150], w: [98, 146] },
        props: [{ type: 'line', from: [14, 154], to: [62, 154], faint: true }, { type: 'plate', at: 'w' }] },
    press: { base: { h: [50, 138], s: [68, 140], p: [120, 140], k: [152, 148], a: [150, 184], t: [164, 184] },
        a: { e: [68, 114], w: [68, 90] },
        b: { e: [88, 154], w: [86, 130] },
        props: [{ type: 'line', from: [30, 150], to: [150, 150], faint: true }, { type: 'db', at: 'w' }] },
    pushup: { base: { a: [40, 180], t: [30, 184], w: [156, 182] },
        a: { k: [74, 166], p: [108, 152], s: [156, 130], h: [172, 124], e: [156, 156] },
        b: { k: [74, 177], p: [108, 172], s: [158, 166], h: [176, 160], e: [134, 176] } },
    incline: { base: { p: [70, 148], s: [100, 106], h: [108, 90], k: [104, 150], a: [104, 183], t: [118, 184] },
        a: { e: [105, 80], w: [109, 56] },
        b: { e: [80, 121], w: [92, 100] },
        props: [{ type: 'line', from: [58, 162], to: [96, 100], faint: true }, { type: 'db', at: 'w' }] },
    vpress: { a: { e: [108, 82], w: [112, 58] },
        b: { e: [106, 34], w: [108, 10] },
        props: [{ type: 'db', at: 'w' }] },
    lateral: { view: 'front',
        a: {},
        b: { e1: [60, 62], w1: [38, 64], e2: [140, 62], w2: [162, 64] },
        props: [{ type: 'db', at: 'w1' }, { type: 'db', at: 'w2' }] },
    vpull: { view: 'front',
        a: { h: [100, 52], s1: [84, 66], s2: [116, 66], e1: [74, 42], e2: [126, 42], w1: [66, 18], w2: [134, 18],
            p1: [92, 116], p2: [108, 116], k1: [92, 150], k2: [108, 150], a1: [94, 182], a2: [106, 182] },
        b: { h: [100, 18], s1: [84, 34], s2: [116, 34], e1: [62, 40], e2: [138, 40], w1: [66, 18], w2: [134, 18],
            p1: [92, 84], p2: [108, 84], k1: [92, 118], k2: [108, 118], a1: [94, 150], a2: [106, 150] },
        props: [{ type: 'line', from: [44, 16], to: [156, 16], gold: true }] },
    pulldown: { view: 'front',
        base: { k1: [88, 140], k2: [112, 140], a1: [88, 176], a2: [112, 176] },
        a: { e1: [74, 42], e2: [126, 42], w1: [66, 18], w2: [134, 18] },
        b: { e1: [64, 84], e2: [136, 84], w1: [70, 58], w2: [130, 58] },
        props: [{ type: 'line', from: { j: 'w1', d: [-12, 0] }, to: { j: 'w2', d: [12, 0] }, gold: true },
            { type: 'line', from: [100, 0], to: { j: 'w1', d: [34, 0] }, faint: true }] },
    row: { base: { p: [80, 112], k: [92, 146], a: [98, 182], t: [112, 184], s: [126, 86], h: [142, 80] },
        a: { e: [126, 112], w: [126, 136] },
        b: { e: [102, 96], w: [118, 114] },
        props: [{ type: 'plate', at: 'w' }] },
    curl: { a: {}, b: { w: [114, 64] }, props: [{ type: 'db', at: 'w' }] },
    pressdown: { a: { w: [118, 70] }, b: { w: [104, 108] },
        props: [{ type: 'line', from: 'w', to: [124, 0], faint: true }, { type: 'db', at: 'w', small: true }] },
    overheadTri: { a: { e: [108, 32], w: [94, 52] }, b: { e: [108, 32], w: [112, 8] }, props: [{ type: 'db', at: 'w' }] },
    legext: { base: { p: [90, 130], s: [84, 78], h: [84, 60], k: [126, 130], e: [86, 104], w: [98, 124] },
        a: { a: [128, 166], t: [142, 168] },
        b: { a: [162, 124], t: [170, 112] },
        props: [{ type: 'line', from: [66, 140], to: [128, 140], faint: true }, { type: 'line', from: { j: 'a', d: [-2, -8] }, to: { j: 'a', d: [6, 8] }, gold: true }] },
    legcurl: { base: { h: [30, 124], s: [46, 130], p: [98, 130], k: [134, 130], e: [40, 152], w: [60, 156] },
        a: { a: [170, 130], t: [176, 142] },
        b: { a: [150, 96], t: [162, 92] },
        props: [{ type: 'line', from: [20, 140], to: [146, 140], faint: true }, { type: 'line', from: { j: 'a', d: [-6, -6] }, to: { j: 'a', d: [6, 6] }, gold: true }] },
    calf: { a: {},
        b: { a: [100, 172], k: [100, 136], p: [100, 100], s: [100, 48], h: [100, 30], e: [100, 74], w: [100, 98] },
        props: [{ type: 'db', at: 'w' }, { type: 'line', from: [90, 186], to: [132, 186], faint: true }] },
    lunge: { legs: 2,
        a: { p: [100, 108], k: [114, 144], a: [118, 182], t: [132, 184], k2: [88, 144], a2: [74, 174], t2: [66, 184], s: [102, 56], h: [102, 38], e: [102, 82], w: [102, 106] },
        b: { p: [100, 136], k: [134, 146], a: [122, 182], t: [136, 184], k2: [92, 174], a2: [62, 176], t2: [54, 184], s: [102, 84], h: [102, 66], e: [102, 110], w: [102, 134] },
        props: [{ type: 'db', at: 'w' }] },
    stepup: { legs: 2,
        a: { p: [96, 114], k: [130, 122], a: [130, 158], t: [144, 158], k2: [94, 148], a2: [92, 182], t2: [106, 184], s: [100, 62], h: [102, 44], e: [100, 88], w: [100, 112] },
        b: { p: [128, 84], k: [132, 120], a: [130, 158], t: [144, 158], k2: [124, 120], a2: [118, 152], t2: [130, 156], s: [130, 32], h: [132, 14], e: [130, 58], w: [130, 82] },
        props: [{ type: 'rect', x: 112, y: 160, w: 52, h: 24 }, { type: 'db', at: 'w' }] },
    crunch: { base: { k: [110, 182], a: [70, 182], t: [60, 184], p: [110, 146] },
        a: { s: [106, 94], h: [104, 76], e: [125, 102], w: [112, 82] },
        b: { s: [148, 114], h: [160, 127], e: [134, 136], w: [156, 142] },
        props: [{ type: 'line', from: 'w', to: [100, 0], faint: true }] },
    kneeraise: { base: { w: [102, 14], e: [102, 38], s: [100, 62], h: [108, 48], p: [100, 114] },
        a: { k: [100, 150], a: [100, 186], t: [110, 190] },
        b: { k: [130, 96], a: [128, 132], t: [140, 134] },
        props: [{ type: 'line', from: [60, 12], to: [140, 12], gold: true }] },
    pallof: { a: { e: [108, 82], w: [124, 64] }, b: { e: [124, 60], w: [148, 60] },
        props: [{ type: 'line', from: 'w', to: [198, 62], faint: true }, { type: 'db', at: 'w', small: true }] },
    plank: { base: { a: [40, 180], t: [30, 184], e: [150, 178], w: [176, 180] },
        a: { k: [72, 170], p: [104, 161], s: [150, 152], h: [168, 147] },
        b: { k: [72, 169], p: [104, 157], s: [150, 151], h: [168, 146] },
        props: [{ type: 'line', from: [10, 186], to: [196, 186], faint: true }] },
    swing: { a: { p: [78, 112], k: [96, 146], s: [124, 86], h: [140, 80], e: [114, 112], w: [100, 134] },
        b: { p: [100, 110], k: [100, 146], s: [100, 58], h: [100, 40], e: [125, 64], w: [148, 62] },
        props: [{ type: 'db', at: 'w' }] },
    uprightRow: { view: 'front', glide: true,
        a: { e1: [86, 92], e2: [114, 92], w1: [94, 114], w2: [106, 114] },
        b: { e1: [62, 58], e2: [138, 58], w1: [92, 72], w2: [108, 72] } },
    birdDog: { legs: 2, base: { s: [150, 136], h: [166, 128], p: [98, 144], k2: [98, 180], a2: [62, 182], t2: [52, 184], e2: [150, 160], w2: [150, 183] },
        a: { e: [150, 160], w: [150, 183], k: [98, 180], a: [62, 182], t: [52, 184] },
        b: { e: [175, 130], w: [198, 126], k: [63, 138], a: [28, 134], t: [18, 128] },
        props: [{ type: 'line', from: [10, 186], to: [196, 186], faint: true }] },
    deadbug: { legs: 2, base: { h: [50, 146], s: [66, 150], p: [118, 150], k2: [124, 114], a2: [160, 114], t2: [166, 104], e2: [68, 124], w2: [70, 100] },
        a: { e: [68, 124], w: [70, 100], k: [124, 114], a: [160, 114], t: [166, 104] },
        b: { e: [42, 144], w: [18, 140], k: [152, 144], a: [188, 146], t: [196, 138] },
        props: [{ type: 'line', from: [10, 160], to: [196, 160], faint: true }] },
    carry: { legs: 2,
        a: { k: [104, 146], a: [108, 182], t: [122, 184], k2: [96, 146], a2: [92, 182], t2: [106, 184], w: [104, 108] },
        b: { k: [96, 146], a: [92, 182], t: [106, 184], k2: [104, 146], a2: [108, 182], t2: [122, 184], w: [104, 108] },
        props: [{ type: 'db', at: 'w' }] },
    backext: { base: { p: [100, 120], k: [125, 145], a: [150, 170], t: [160, 162] },
        a: { s: [110, 170], h: [116, 186], e: [106, 150], w: [112, 160] },
        b: { s: [63, 83], h: [51, 71], e: [70, 104], w: [82, 92] },
        props: [{ type: 'line', from: [88, 134], to: [110, 112], gold: true }, { type: 'line', from: [146, 178], to: [164, 160], faint: true }] },
    abduction: { view: 'front', base: { e1: [78, 84], e2: [122, 84], w1: [90, 106], w2: [110, 106] },
        a: {}, b: { k2: [118, 144], a2: [134, 178] } },
    fly: { view: 'front', glide: true,
        a: { e1: [72, 92], w1: [62, 112], e2: [128, 92], w2: [138, 112] },
        b: { e1: [76, 80], w1: [96, 74], e2: [124, 80], w2: [104, 74] },
        props: [{ type: 'line', from: 'w1', to: [8, 184], faint: true }, { type: 'line', from: 'w2', to: [192, 184], faint: true }] },
    pullover: { a: { e: [122, 46], w: [144, 34] }, b: { e: [108, 83], w: [114, 106] },
        props: [{ type: 'line', from: 'w', to: [196, 10], faint: true }, { type: 'db', at: 'w', small: true }] },
    facepull: { glide: true, a: { e: [124, 56], w: [148, 54] }, b: { e: [78, 45], w: [101, 38] },
        props: [{ type: 'line', from: 'w', to: [198, 50], faint: true }] },
    legpress: { base: { s: [48, 116], h: [36, 106], p: [80, 156], e: [60, 140], w: [76, 150] },
        a: { k: [92, 122], a: [122, 130], t: [130, 117] },
        b: { k: [110, 137], a: [141, 119], t: [149, 106] },
        props: [{ type: 'line', from: { j: 't', d: [-6, -14] }, to: { j: 't', d: [12, 16] }, gold: true }, { type: 'line', from: [30, 120], to: [78, 166], faint: true }] },
};
Object.assign(GUIDE_DEMOS, {
    dip: { base: { w: [100, 108] },
        a: { e: [98, 84], k: [108, 140], a: [96, 166], t: [104, 176] },
        b: { s: [104, 80], h: [106, 62], p: [98, 132], e: [79, 92], k: [108, 164], a: [92, 186], t: [102, 192] },
        props: [{ type: 'line', from: [80, 110], to: [122, 110], gold: true }] },
    frontRaise: { a: {}, b: { e: [126, 58], w: [150, 56] }, props: [{ type: 'db', at: 'w' }] },
    // Bent over, seen from the front: the torso is foreshortened, the arms open out to the sides
    reverseFly: { view: 'front', base: { h: [100, 76], s1: [84, 88], s2: [116, 88] },
        a: { e1: [84, 112], w1: [90, 134], e2: [116, 112], w2: [110, 134] },
        b: { e1: [60, 82], w1: [38, 74], e2: [140, 82], w2: [162, 74] },
        props: [{ type: 'db', at: 'w1' }, { type: 'db', at: 'w2' }] },
    shrug: { a: {}, b: { s: [100, 51], e: [100, 77], w: [100, 101] }, props: [{ type: 'db', at: 'w' }] },
    adduction: { view: 'front', base: { e1: [78, 84], e2: [122, 84], w1: [90, 106], w2: [110, 106] },
        a: { k1: [82, 146], a1: [72, 180], k2: [118, 146], a2: [128, 180] }, b: {} },
    rollout: { base: { k: [70, 180], a: [40, 182], t: [32, 184] },
        a: { p: [78, 146], s: [112, 112], h: [128, 106], e: [116, 140], w: [120, 168] },
        b: { p: [94, 160], s: [146, 150], h: [162, 144], e: [168, 158], w: [190, 168] },
        props: [{ type: 'plate', at: 'w' }] },
    woodchop: { view: 'front', glide: true,
        a: { e1: [104, 46], w1: [140, 36], e2: [126, 48], w2: [146, 38] },
        b: { e1: [74, 100], w1: [64, 136], e2: [94, 102], w2: [70, 140] },
        props: [{ type: 'line', from: 'w2', to: [196, 10], faint: true }] },
});
GUIDE_DEMOS.legcurlSeated = { ...GUIDE_DEMOS.legext, a: GUIDE_DEMOS.legext.b, b: { a: [118, 162], t: [124, 176] } };

function demoPose(demo, which) {
    const base = demo.view === 'front' ? FRONT_BASE : SIDE_BASE;
    const pose = { ...base, ...(demo.base || {}), ...(which === 'a' ? demo.a : { ...demo.a, ...demo.b }) };
    if (demo.view === 'front') {
        pose.n = [(pose.s1[0] + pose.s2[0]) / 2, (pose.s1[1] + pose.s2[1]) / 2];
        pose.pm = [(pose.p1[0] + pose.p2[0]) / 2, (pose.p1[1] + pose.p2[1]) / 2];
    }
    return pose;
}

function demoPoint(ref, pose) {
    if (typeof ref === 'string') return pose[ref];
    if (Array.isArray(ref)) return ref;
    const j = pose[ref.j];
    return [j[0] + ref.d[0], j[1] + ref.d[1]];
}

// A pose part of the way from A to B that keeps every limb its length. Limbs swing from the shoulder and hip;
// where a hand or foot stays put (bar, floor), the elbow or knee is found between its two fixed ends.
const DEMO_CHAINS = {
    side: [['p', 's', 'h'], ['s', 'e', 'w'], ['p', 'k', 'a', 't'], ['p', 'k2', 'a2', 't2']],
    front: [['s1', 'e1', 'w1'], ['s2', 'e2', 'w2'], ['p1', 'k1', 'a1'], ['p2', 'k2', 'a2']],
};

function demoFrame(demo, A, B, u) {
    const mix = (a, b) => a + (b - a) * u;
    const pose = Object.fromEntries(Object.keys(A).map(j => [j, A[j].map((v, i) => mix(v, B[j][i]))]));
    const span = (P, a, b) => Math.hypot(P[b][0] - P[a][0], P[b][1] - P[a][1]);
    const swing = (a, b) => {   // b turns around a, the short way
        const angle = P => Math.atan2(P[b][1] - P[a][1], P[b][0] - P[a][0]);
        const turn = Math.atan2(Math.sin(angle(B) - angle(A)), Math.cos(angle(B) - angle(A)));
        const len = mix(span(A, a, b), span(B, a, b)), t = angle(A) + turn * u;
        pose[b] = [pose[a][0] + len * Math.cos(t), pose[a][1] + len * Math.sin(t)];
    };
    // glide: limbs moving toward or away from the viewer, where a straight path reads better than a swing
    const planted = j => Math.hypot(B[j][0] - A[j][0], B[j][1] - A[j][1]) < 6;
    if (!demo.glide) DEMO_CHAINS[demo.view === 'front' ? 'front' : 'side'].forEach(([a, b, c, d]) => {
        if (!A[b] || !A[c]) return;
        if (b !== 's' && planted(c)) {
            const l1 = mix(span(A, a, b), span(B, a, b)), l2 = mix(span(A, b, c), span(B, b, c));
            const dx = pose[c][0] - pose[a][0], dy = pose[c][1] - pose[a][1], dist = Math.max(0.01, Math.hypot(dx, dy));
            const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
            const bend = P => (P[c][0] - P[a][0]) * (P[b][1] - P[a][1]) - (P[c][1] - P[a][1]) * (P[b][0] - P[a][0]);
            const side = Math.abs(bend(A)) > Math.abs(bend(B)) ? Math.sign(bend(A)) : Math.sign(bend(B));
            if (dist < l1 + l2) pose[b] = [pose[a][0] + (dx * along - dy * out * side) / dist, pose[a][1] + (dy * along + dx * out * side) / dist];
        } else {
            swing(a, b);
            swing(b, c);
        }
        if (d && A[d]) swing(c, d);
    });
    if (demo.view === 'front') {
        pose.n = [(pose.s1[0] + pose.s2[0]) / 2, (pose.s1[1] + pose.s2[1]) / 2];
        pose.pm = [(pose.p1[0] + pose.p2[0]) / 2, (pose.p1[1] + pose.p2[1]) / 2];
    }
    return pose;
}

// The same easing both ways, as numbers (cubic-bezier .45 0 .35 1): everything is drawn frame by frame, so hands stay on the bar
function demoEase(x) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 24; i++) {
        const t = (lo + hi) / 2;
        if (3 * (1 - t) * (1 - t) * t * 0.45 + 3 * (1 - t) * t * t * 0.35 + t * t * t < x) lo = t; else hi = t;
    }
    const t = (lo + hi) / 2;
    return 3 * (1 - t) * t * t + t * t * t;
}

const DEMO_STEPS = 8;
const DEMO_GO = Array.from({ length: DEMO_STEPS + 1 }, (_, i) => i / DEMO_STEPS);
const DEMO_TIMES = [...DEMO_GO.map(x => x * 0.42), ...DEMO_GO.map(x => 0.58 + x * 0.42)].map(t => t.toFixed(4)).join(';');

// One SVG element; attrs(pose) gives its moving attributes
function demoEl(tag, frames, attrs, extra) {
    const all = frames.map(attrs);
    const moving = Object.keys(all[0]).filter(k => all.some(f => f[k] !== all[0][k])).map(k =>
        `<animate attributeName="${k}" dur="3.4s" repeatCount="indefinite" calcMode="linear" keyTimes="${DEMO_TIMES}" values="${[...all, ...all.slice().reverse()].map(f => f[k]).join(';')}"/>`).join('');
    return `<${tag} ${Object.entries(all[0]).map(([k, v]) => `${k}="${v}"`).join(' ')} ${extra}>${moving}</${tag}>`;
}

// A limb: two round ends of their own thickness joined by straight sides
function limbPath(a, b, ra, rb) {
    const n = v => v.toFixed(1);
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.max(0.01, Math.hypot(dx, dy));
    const dir = Math.atan2(dy, dx), lean = Math.acos(Math.max(-1, Math.min(1, (ra - rb) / len)));
    const at = (c, r, angle) => `${n(c[0] + r * Math.cos(angle))} ${n(c[1] + r * Math.sin(angle))}`;
    return `M${at(a, ra, dir + lean)}A${ra} ${ra} 0 1 1 ${at(a, ra, dir - lean)}L${at(b, rb, dir - lean)}A${rb} ${rb} 0 0 1 ${at(b, rb, dir + lean)}Z`;
}

function guideDemoSvg(move) {
    const demo = GUIDE_DEMOS[move];
    if (!demo) return '';
    const A = demoPose(demo, 'a');
    const B = demoPose(demo, 'b');
    // Reduce Motion: the starting pose, standing still
    const frames = prefersReducedMotion() ? [A] : DEMO_GO.map(x => demoFrame(demo, A, B, demoEase(x)));
    const r = n => Math.round(n * 10) / 10;
    const line = (from, to, cls) => demoEl('line', frames, P => {
        const a = demoPoint(from, P), b = demoPoint(to, P);
        return { x1: r(a[0]), y1: r(a[1]), x2: r(b[0]), y2: r(b[1]) };
    }, `class="${cls}"`);
    const limb = ([m, n, ra, rb], cls) => demoEl('path', frames, P => ({ d: limbPath(P[m], P[n], ra, rb) }), `class="${cls}"`);
    const circle = (j, extra) => demoEl('circle', frames, P => ({ cx: r(P[j][0]), cy: r(P[j][1]) }), extra);
    const props = demo.props || [];
    const parts = [];
    // Scenery and cables behind the figure
    props.filter(p => p.type === 'rect').forEach(p => parts.push(`<rect class="gd-faint-fill" x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="3"/>`));
    props.filter(p => p.type === 'line' && p.faint).forEach(p => parts.push(line(p.from, p.to, 'gd-faint')));
    parts.push('<line class="gd-floor" x1="6" y1="186" x2="194" y2="186"/>');
    if (demo.legs === 2) BACK_LEG.forEach(l => parts.push(limb(l, 'gd-limb back')));
    if (demo.view !== 'front' && A.e2) BACK_ARM.forEach(l => parts.push(limb(l, 'gd-limb back')));
    (demo.view === 'front' ? FRONT_LIMBS : SIDE_LIMBS).forEach(l => parts.push(limb(l, 'gd-limb')));
    parts.push(circle('h', 'r="9.5" class="gd-head"'));
    // Equipment in front, in gold
    props.forEach(p => {
        if (p.type === 'line' && !p.faint) parts.push(line(p.from, p.to, 'gd-gear'));
        if (p.type === 'plate') parts.push(circle(p.at, 'r="12" class="gd-plate"'));
        if (p.type === 'db') {
            const w = p.small ? 8 : 16;
            parts.push(demoEl('rect', frames, P => ({ x: r(P[p.at][0] - w / 2), y: r(P[p.at][1] - 4) }), `width="${w}" height="8" rx="3" class="gd-db"`));
        }
    });
    return `<svg class="guide-demo" viewBox="0 0 200 200" aria-hidden="true">${parts.join('')}</svg>`;
}

// ── The sheet ──
function openGuide(id, inWorkout = false) {
    haptic();
    const ex = inWorkout ? workoutExercise(id) : PROGRAMS[currentProgram].exercises.find(e => e.id === id);
    if (!ex) return;
    const week = inWorkout && activeWorkout ? activeWorkout.week : (todayWeek !== null ? todayWeek : getCurrentWeek());
    showGuide(ex, exerciseDisplayName(ex, week), prescriptionText(ex));
}

// From the exercise library (no program around it): the meta line is the equipment
function openLibraryGuide(name) {
    haptic();
    const entry = exerciseLibrary().find(e => e.name === name) || { name };
    showGuide(entry, name, EQUIPMENT[entry.equipment] || '');
}

// Rendered bronze clips for the few exercises the licensed 3DDisco animations show exactly (bodyweight moves,
// plus a bench press with gold equipment added). Frame sheets in clips/ (tools/proto/basemesh/clips.html makes them;
// the model file never leaves the owner's Mac). Everything else keeps the drawn figure.
const GUIDE_CLIPS = {
    bench: { match: /^(barbell bench press|bench press|close-grip bench press|smith machine bench)$/, frames: 32, ms: 2133 },
    benchdb: { match: /^(db|dumbbell) bench press$/, frames: 32, ms: 2133 },
    pushup: { match: /^(close-grip |diamond |deficit )?push-ups?$/, frames: 26, ms: 1767 },
    crunch: { match: /^crunch(es)?$/, frames: 23, ms: 1500 },
    squat: { match: /^(bodyweight|air) squats?$/, frames: 34, ms: 2267 },
};
const CLIP_COLS = 8;
let guideClipTimer = null;

function guideClip(name) {
    const n = String(name || '').trim().toLowerCase();
    return Object.keys(GUIDE_CLIPS).find(k => GUIDE_CLIPS[k].match.test(n)) || null;
}

function guideClipHtml(key, move) {
    const sex = typeof bodySex === 'function' && bodySex() === 'f' ? 'f' : 'm';
    const rows = Math.ceil(GUIDE_CLIPS[key].frames / CLIP_COLS);
    return `<div class="guide-clip" data-clip="${key}" role="img" aria-label="${escapeHtml(tr('How the movement looks'))}"
        style="background-image:url('clips/${key}-${sex}.webp');background-size:${CLIP_COLS * 100}% ${rows * 100}%"></div>
        <template class="guide-clip-fallback">${guideDemoSvg(move)}</template>`;
}

// Steps through the sheet; Reduce Motion keeps the first frame. A sheet that can't load gives way to the drawn figure.
function playGuideClip() {
    clearInterval(guideClipTimer);
    const el = document.querySelector('#guideBody .guide-clip');
    if (!el) return;
    const c = GUIDE_CLIPS[el.dataset.clip], rows = Math.ceil(c.frames / CLIP_COLS);
    const url = el.style.backgroundImage.slice(5, -2), probe = new Image();
    probe.onerror = () => { const fb = el.nextElementSibling; if (fb && el.isConnected) el.outerHTML = fb.innerHTML; clearInterval(guideClipTimer); };
    probe.src = url;
    let i = 0;
    const show = () => {
        el.style.backgroundPosition = `${(i % CLIP_COLS) / (CLIP_COLS - 1) * 100}% ${rows > 1 ? Math.floor(i / CLIP_COLS) / (rows - 1) * 100 : 0}%`;
    };
    show();
    if (prefersReducedMotion()) return;
    guideClipTimer = setInterval(() => { if (!el.isConnected) return clearInterval(guideClipTimer); i = (i + 1) % c.frames; show(); }, c.ms / c.frames);
}

function showGuide(ex, name, meta) {
    const move = guideMove(name) || guideMove(ex.name);
    const text = GUIDE_TEXT[move];
    const muscles = exerciseMuscles(name).main.length ? exerciseMuscles(name) : exerciseMuscles(ex.name);
    document.getElementById('guideBody').innerHTML = `
        ${move || guideClip(name) ? `<div class="guide-stage">${guideClip(name) ? guideClipHtml(guideClip(name), move) : guideDemoSvg(move)}</div>` : ''}
        <h2 class="guide-title">${escapeHtml(name)}</h2>
        <div class="guide-meta">${escapeHtml(meta)}</div>
        ${muscles.main.length ? `
            <div class="guide-body">${bodyMapSvg({ main: muscles.main, extra: muscles.extra, compact: true })}
                <div class="guide-muscles">
                    ${muscles.main.map(g => `<span class="gm primary">${escapeHtml(muscleGroupName(g))}</span>`).join('')}
                    ${muscles.extra.map(g => `<span class="gm">${escapeHtml(muscleGroupName(g))}</span>`).join('')}
                </div>
            </div>` : ''}
        ${ex.note && !ex.alternates ? `<div class="guide-note"><span>Coach's note</span><p>${escapeHtml(ex.note)}</p></div>` : ''}
        ${text ? `
            <div class="section-head"><h3>How to</h3></div>
            <ol class="guide-cues">${text.cues.map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ol>
            <div class="section-head"><h3>Avoid</h3></div>
            <ul class="guide-avoid">${text.avoid.map(c => `<li>${escapeHtml(c)}</li>`).join('')}</ul>`
            : '<p class="guide-empty">No guide for your own exercises yet. Your notes and history work as usual.</p>'}
        <p class="guide-foot">If something hurts, stop and swap it out.</p>
    `;
    document.getElementById('guideModal').classList.add('active');
    playGuideClip();
}

function closeGuide() {
    clearInterval(guideClipTimer);
    document.getElementById('guideModal').classList.remove('active');
}

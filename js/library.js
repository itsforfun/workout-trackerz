// ════════════════════════════════════════════
//  EXERCISE LIBRARY: every exercise the app knows, with the muscles it trains and the equipment it needs
// ════════════════════════════════════════════

// Muscle groups, as shown on the anatomy map (`body`: shape names in js/anatomy-data.js)
const MUSCLE_GROUPS = [
    { id: 'ch', name: 'Chest', body: ['chest'] },
    { id: 'sh', name: 'Shoulders', body: ['deltoids'] },
    { id: 'bi', name: 'Biceps', body: ['biceps'] },
    { id: 'tr', name: 'Triceps', body: ['triceps'] },
    { id: 'fa', name: 'Forearms', body: ['forearm'] },
    { id: 'ab', name: 'Abs', body: ['abs'] },
    { id: 'ob', name: 'Obliques', body: ['obliques'] },
    { id: 'tp', name: 'Traps', body: ['trapezius'] },
    { id: 'ub', name: 'Upper back', body: ['upper-back'] },
    { id: 'lb', name: 'Lower back', body: ['lower-back'] },
    { id: 'gl', name: 'Glutes', body: ['gluteal'] },
    { id: 'qd', name: 'Quads', body: ['quadriceps'] },
    { id: 'hm', name: 'Hamstrings', body: ['hamstring'] },
    { id: 'ad', name: 'Adductors', body: ['adductors'] },
    { id: 'cf', name: 'Calves', body: ['calves', 'tibialis'] },
];

const EQUIPMENT = { bb: 'Barbell', db: 'Dumbbells', kb: 'Kettlebell', cb: 'Cable', mc: 'Machine', sm: 'Smith machine', bn: 'Band', bw: 'Bodyweight' };

// Movement families: [id, name, exercises], most common variant first (that order is the default sort).
// Exercise: [name, equipment, unit, main muscles, supporting muscles, focus note?]
// Units: kg (bar/stack), kg/DB (per dumbbell), kg/side (per side or arm), reps/+kg (bodyweight or band; reps tracked,
// extra weight optional), kg+ (added weight only), kg assist (less is harder)
const LIBRARY_FAMILIES = [
    // Chest
    ['flatPress', 'Flat press', [
        ['Barbell Bench Press', 'bb', 'kg', 'ch tr', 'sh'],
        ['DB Bench Press', 'db', 'kg/DB', 'ch', 'tr sh'],
        ['Machine Chest Press', 'mc', 'kg', 'ch', 'tr sh'],
        ['Smith Machine Bench', 'sm', 'kg', 'ch', 'tr sh'],
        ['Flat DB Press', 'db', 'kg/DB', 'ch', 'tr sh'],
        ['Close-Grip Bench Press', 'bb', 'kg', 'tr ch', 'sh', 'triceps'],
        ['Single-Arm Cable Press', 'cb', 'kg/side', 'ch', 'tr ob', 'one side at a time'],
        ['Svend Press', 'db', 'kg', 'ch', 'sh', 'inner squeeze'],
    ]],
    ['inclinePress', 'Incline press', [
        ['Incline DB Press', 'db', 'kg/DB', 'ch sh', 'tr', 'upper chest'],
        ['Incline Barbell Press', 'bb', 'kg', 'ch sh', 'tr', 'upper chest'],
        ['Incline Machine Press', 'mc', 'kg', 'ch sh', 'tr', 'upper chest'],
        ['Incline Smith Press', 'sm', 'kg', 'ch sh', 'tr', 'upper chest'],
        ['Plate-Loaded Incline Press', 'mc', 'kg', 'ch sh', 'tr', 'upper chest'],
        ['Landmine Press', 'bb', 'kg', 'sh ch', 'tr', 'shoulder-friendly'],
    ]],
    ['declinePress', 'Decline press', [
        ['Decline Bench Press', 'bb', 'kg', 'ch', 'tr', 'lower chest'],
        ['Decline DB Press', 'db', 'kg/DB', 'ch', 'tr', 'lower chest'],
        ['Decline Smith Press', 'sm', 'kg', 'ch', 'tr', 'lower chest'],
    ]],
    ['pushUp', 'Push-up', [
        ['Push-Ups', 'bw', 'reps/+kg', 'ch tr', 'sh ab'],
        ['Incline Push-Ups', 'bw', 'reps/+kg', 'ch tr', 'sh', 'easier'],
        ['Decline Push-Ups', 'bw', 'reps/+kg', 'ch sh', 'tr', 'upper chest'],
        ['Deficit Push-Ups', 'bw', 'reps/+kg', 'ch tr', 'sh', 'deeper stretch'],
        ['Close-Grip Push-Ups', 'bw', 'reps/+kg', 'tr ch', 'sh', 'triceps'],
        ['Diamond Push-Ups', 'bw', 'reps/+kg', 'tr ch', 'sh', 'triceps'],
    ]],
    ['dip', 'Dips', [
        ['Weighted Dips', 'bw', 'reps/+kg', 'ch tr', 'sh'],
        ['Chest Dips', 'bw', 'reps/+kg', 'ch tr', 'sh', 'lower chest, lean forward'],
        ['Bar Dips', 'bw', 'reps/+kg', 'tr ch', 'sh', 'triceps, stay upright'],
        ['Machine Dip', 'mc', 'kg', 'tr ch', 'sh'],
        ['Bench Dips', 'bw', 'reps/+kg', 'tr', 'ch sh'],
    ]],
    ['chestFly', 'Fly', [
        ['Cable Fly', 'cb', 'kg/side', 'ch', 'sh', 'mid chest'],
        ['Pec Deck Fly', 'mc', 'kg', 'ch', 'sh'],
        ['DB Fly', 'db', 'kg/DB', 'ch', 'sh'],
        ['Low-to-High Cable Fly', 'cb', 'kg/side', 'ch', 'sh', 'upper chest'],
        ['Incline Cable Fly', 'cb', 'kg/side', 'ch', 'sh', 'upper chest'],
        ['Incline DB Fly', 'db', 'kg/DB', 'ch', 'sh', 'upper chest'],
        ['High-to-Low Cable Fly', 'cb', 'kg/side', 'ch', 'sh', 'lower chest'],
    ]],
    // Shoulders
    ['overheadPress', 'Overhead press', [
        ['Barbell Overhead Press', 'bb', 'kg', 'sh tr', 'ch ab'],
        ['Seated DB Shoulder Press', 'db', 'kg/DB', 'sh tr', ''],
        ['Standing DB Press', 'db', 'kg/DB', 'sh tr', 'ab'],
        ['Machine Shoulder Press', 'mc', 'kg', 'sh tr', ''],
        ['Seated Barbell Press', 'bb', 'kg', 'sh tr', ''],
        ['Smith Shoulder Press', 'sm', 'kg', 'sh tr', ''],
        ['Arnold Press', 'db', 'kg/DB', 'sh', 'tr', 'front and side delts'],
        ['Landmine Single-Arm Press', 'bb', 'kg', 'sh', 'ch tr ob', 'shoulder-friendly'],
        ['Z-Press', 'bb', 'kg', 'sh tr', 'ab', 'seated on the floor, core'],
        ['Push Press', 'bb', 'kg', 'sh tr', 'qd gl', 'legs help'],
        ['Kettlebell Press', 'kb', 'kg', 'sh tr', 'ab'],
        ['Band Overhead Press', 'bn', 'reps/+kg', 'sh tr', ''],
        ['Pike Push-Ups', 'bw', 'reps/+kg', 'sh tr', 'ch'],
    ]],
    ['lateralRaise', 'Lateral raise', [
        ['DB Lateral Raise', 'db', 'kg/DB', 'sh', 'tp'],
        ['Cable Lateral Raise', 'cb', 'kg/side', 'sh', 'tp'],
        ['Machine Lateral Raise', 'mc', 'kg', 'sh', 'tp'],
        ['Lying Cable Lateral Raise', 'cb', 'kg/side', 'sh', '', 'hard at the bottom'],
        ['Single-Arm Cable Lateral Raise', 'cb', 'kg/side', 'sh', ''],
        ['Lean-Away DB Lateral Raise', 'db', 'kg/DB', 'sh', '', 'more stretch'],
        ['Seated DB Lateral Raise', 'db', 'kg/DB', 'sh', '', 'strict'],
        ['Band Lateral Raise', 'bn', 'reps/+kg', 'sh', ''],
    ]],
    ['uprightRow', 'Upright row', [
        ['Cable Upright Row', 'cb', 'kg', 'sh tp', 'bi', 'side delts'],
        ['Barbell Upright Row', 'bb', 'kg', 'sh tp', 'bi', 'wide grip'],
        ['DB Upright Row', 'db', 'kg/DB', 'sh tp', 'bi'],
    ]],
    ['frontRaise', 'Front raise', [
        ['DB Front Raise', 'db', 'kg/DB', 'sh', 'ch'],
        ['Cable Front Raise', 'cb', 'kg', 'sh', 'ch'],
        ['Plate Front Raise', 'bb', 'kg', 'sh', 'ch tp'],
    ]],
    ['rearDelt', 'Rear delts', [
        ['Face Pull', 'cb', 'kg', 'sh ub', 'tp'],
        ['Reverse Pec Deck', 'mc', 'kg', 'sh', 'ub tp'],
        ['Rear Delt DB Fly', 'db', 'kg/DB', 'sh', 'ub tp'],
        ['Cable Rear Delt Fly', 'cb', 'kg/side', 'sh', 'ub'],
        ['Incline Y-Raise', 'db', 'kg/DB', 'sh tp', 'ub', 'lower traps'],
        ['Band Face Pull', 'bn', 'reps/+kg', 'sh ub', 'tp'],
        ['Band Pull-Apart', 'bn', 'reps/+kg', 'sh ub', 'tp'],
    ]],
    // Triceps
    ['pressdown', 'Pressdown', [
        ['Rope Pressdown', 'cb', 'kg', 'tr', ''],
        ['Straight-Bar Pressdown', 'cb', 'kg', 'tr', ''],
        ['Single-Arm Cable Pressdown', 'cb', 'kg/side', 'tr', ''],
        ['Band Pressdown', 'bn', 'reps/+kg', 'tr', ''],
    ]],
    ['triOverhead', 'Overhead extension', [
        ['Overhead Cable Extension', 'cb', 'kg', 'tr', '', 'long head stretch'],
        ['DB Overhead Extension', 'db', 'kg/DB', 'tr', '', 'long head stretch'],
        ['Single-Arm DB Overhead Extension', 'db', 'kg/DB', 'tr', ''],
    ]],
    ['skullCrusher', 'Skull crusher', [
        ['EZ-Bar Skull Crusher', 'bb', 'kg', 'tr', ''],
        ['DB Skull Crusher', 'db', 'kg/DB', 'tr', ''],
        ['JM Press', 'bb', 'kg', 'tr', 'ch'],
        ['Tate Press', 'db', 'kg/DB', 'tr', ''],
    ]],
    ['triKickback', 'Kickback', [
        ['Triceps Kickback', 'db', 'kg/DB', 'tr', ''],
        ['Cable Triceps Kickback', 'cb', 'kg/side', 'tr', ''],
    ]],
    // Biceps and forearms
    ['curl', 'Curl', [
        ['DB Curl', 'db', 'kg/DB', 'bi', 'fa'],
        ['Barbell Curl', 'bb', 'kg', 'bi', 'fa'],
        ['EZ-Bar Curl', 'bb', 'kg', 'bi', 'fa'],
        ['Cable Curl', 'cb', 'kg', 'bi', 'fa'],
        ['Machine Curl', 'mc', 'kg', 'bi', ''],
        ['High-Cable Curl', 'cb', 'kg/side', 'bi', '', 'peak contraction'],
        ['Drag Curl', 'bb', 'kg', 'bi', '', 'elbows back'],
        ['Zottman Curl', 'db', 'kg/DB', 'bi fa', '', 'forearms on the way down'],
        ['Band Curl', 'bn', 'reps/+kg', 'bi', 'fa'],
    ]],
    ['stretchCurl', 'Stretched curl', [
        ['Seated DB Incline Curl', 'db', 'kg/DB', 'bi', '', 'long head stretch'],
        ['Bayesian Cable Curl', 'cb', 'kg/side', 'bi', '', 'long head stretch'],
        ['Incline Cable Curl', 'cb', 'kg', 'bi', '', 'long head stretch'],
    ]],
    ['preacherCurl', 'Preacher curl', [
        ['Preacher Curl Machine', 'mc', 'kg', 'bi', ''],
        ['EZ-Bar Preacher Curl', 'bb', 'kg', 'bi', ''],
        ['DB Preacher Curl', 'db', 'kg/DB', 'bi', ''],
        ['Cable Preacher Curl', 'cb', 'kg', 'bi', ''],
        ['Spider Curl', 'db', 'kg/DB', 'bi', '', 'short head'],
        ['Concentration Curl', 'db', 'kg/DB', 'bi', ''],
    ]],
    ['hammerCurl', 'Hammer curl', [
        ['Hammer Curl', 'db', 'kg/DB', 'bi fa', ''],
        ['Rope Hammer Curl', 'cb', 'kg', 'bi fa', ''],
        ['Cross-Body Hammer Curl', 'db', 'kg/DB', 'bi fa', ''],
        ['Reverse Curl', 'bb', 'kg', 'fa bi', '', 'forearms'],
    ]],
    ['grip', 'Forearms and grip', [
        ['Wrist Curl', 'db', 'kg/DB', 'fa', ''],
        ['Barbell Wrist Curl', 'bb', 'kg', 'fa', ''],
        ['Reverse Wrist Curl', 'db', 'kg/DB', 'fa', '', 'top of the forearm'],
        ['Dead Hang', 'bw', 'reps/+kg', 'fa', 'ub sh', 'grip'],
        ['Plate Pinch', 'bb', 'kg', 'fa', '', 'grip'],
    ]],
    // Back
    ['pullUp', 'Pull-up', [
        ['Pull-Ups', 'bw', 'reps/+kg', 'ub bi', 'fa ab'],
        ['Chin-Ups', 'bw', 'reps/+kg', 'ub bi', 'fa', 'more biceps'],
        ['Neutral-Grip Pull-Ups', 'bw', 'reps/+kg', 'ub bi', 'fa'],
        ['Assisted Pull-Up Machine', 'mc', 'kg assist', 'ub bi', ''],
        ['Band-Assisted Pull-Ups', 'bn', 'reps/+kg', 'ub bi', 'fa', 'easier'],
        ['Negative Pull-Ups', 'bw', 'reps/+kg', 'ub bi', 'fa', 'slow lowering'],
    ]],
    ['pulldown', 'Pulldown', [
        ['Lat Pulldown', 'cb', 'kg', 'ub bi', 'fa'],
        ['Lat Pulldown (Wide Grip)', 'cb', 'kg', 'ub', 'bi', 'width'],
        ['Close-Grip Lat Pulldown', 'cb', 'kg', 'ub bi', ''],
        ['Neutral-Grip Lat Pulldown', 'cb', 'kg', 'ub bi', ''],
        ['Lat Pulldown (Underhand)', 'cb', 'kg', 'ub bi', '', 'more biceps'],
        ['Single-Arm Cable Pulldown', 'cb', 'kg/side', 'ub', 'bi'],
        ['Kneeling Single-Arm Pulldown', 'cb', 'kg/side', 'ub', 'bi', 'lats, long stretch'],
        ['Machine Pulldown', 'mc', 'kg', 'ub bi', ''],
        ['Band Lat Pulldown', 'bn', 'reps/+kg', 'ub', 'bi'],
    ]],
    ['freeRow', 'Free-weight row', [
        ['Barbell Row', 'bb', 'kg', 'ub', 'bi lb sh'],
        ['One-Arm DB Row', 'db', 'kg/DB', 'ub', 'bi sh'],
        ['Chest-Supported Row', 'db', 'kg/DB', 'ub', 'bi sh', 'no lower-back strain'],
        ['Incline DB Row', 'db', 'kg/DB', 'ub', 'bi sh', 'no lower-back strain'],
        ['T-Bar Row', 'bb', 'kg', 'ub', 'bi sh'],
        ['Pendlay Row', 'bb', 'kg', 'ub', 'bi lb', 'from the floor each rep'],
        ['Seal Row', 'bb', 'kg', 'ub', 'bi sh', 'no lower-back strain'],
        ['Yates Row', 'bb', 'kg', 'ub', 'bi lb', 'underhand, more upright'],
        ['Meadows Row', 'bb', 'kg', 'ub', 'bi sh', 'one arm, landmine'],
        ['Kroc Row', 'db', 'kg/DB', 'ub', 'bi fa tp', 'heavy, high reps'],
        ['Helms Row', 'db', 'kg/DB', 'ub', 'bi sh', 'upper back'],
    ]],
    ['cableRow', 'Cable and machine row', [
        ['Seated Cable Row', 'cb', 'kg', 'ub', 'bi'],
        ['Seated Cable Row (Wide Grip)', 'cb', 'kg', 'ub sh', 'bi', 'upper back, rear delts'],
        ['Single-Arm Cable Row', 'cb', 'kg/side', 'ub', 'bi'],
        ['Chest-Supported Machine Row', 'mc', 'kg', 'ub', 'bi sh'],
        ['Machine High Row', 'mc', 'kg', 'ub', 'bi sh'],
        ['Inverted Row', 'bw', 'reps/+kg', 'ub', 'bi ab'],
        ['Band Row', 'bn', 'reps/+kg', 'ub', 'bi'],
    ]],
    ['straightArm', 'Straight-arm pulldown', [
        ['Cable Straight-Arm Pulldown', 'cb', 'kg', 'ub', 'tr ab', 'lats'],
        ['Rope Straight-Arm Pulldown', 'cb', 'kg', 'ub', 'tr ab', 'lats'],
        ['DB Pullover', 'db', 'kg/DB', 'ub ch', 'tr'],
        ['Machine Pullover', 'mc', 'kg', 'ub', 'tr'],
    ]],
    ['shrug', 'Shrug', [
        ['DB Shrug', 'db', 'kg/DB', 'tp', 'fa'],
        ['Barbell Shrug', 'bb', 'kg', 'tp', 'fa'],
        ['Cable Shrug', 'cb', 'kg', 'tp', ''],
        ['Smith Shrug', 'sm', 'kg', 'tp', 'fa'],
        ['Trap-Bar Shrug', 'bb', 'kg', 'tp', 'fa'],
        ['Kelso Shrug', 'db', 'kg/DB', 'tp ub', '', 'mid traps, chest on a bench'],
    ]],
    ['carry', 'Carry', [
        ['Farmer Carry', 'db', 'kg/DB', 'fa tp', 'ab gl'],
        ['Trap-Bar Carry', 'bb', 'kg', 'fa tp', 'ab gl'],
        ['Suitcase Carry', 'db', 'kg/side', 'ob ab', 'fa tp', 'one side, obliques'],
        ['Front-Rack Carry', 'kb', 'kg/side', 'ab', 'ub sh', 'core, upright'],
        ['Overhead Carry', 'kb', 'kg/side', 'sh ab', 'tp', 'shoulder stability'],
    ]],
    // Hinges
    ['deadlift', 'Deadlift', [
        ['Barbell Deadlift', 'bb', 'kg', 'hm gl lb', 'ub tp fa'],
        ['Trap-Bar Deadlift', 'bb', 'kg', 'qd gl hm', 'lb tp fa', 'easier on the back'],
        ['Sumo Deadlift', 'bb', 'kg', 'gl ad hm', 'lb qd', 'wide stance'],
        ['Barbell Rack Pull', 'bb', 'kg', 'lb gl', 'hm tp', 'top half'],
        ['Deficit Deadlift', 'bb', 'kg', 'hm gl lb', 'qd', 'off the floor'],
        ['Snatch-Grip Deadlift', 'bb', 'kg', 'hm gl ub', 'lb tp', 'upper back'],
        ['Kettlebell Deadlift', 'kb', 'kg', 'gl hm', 'lb', 'learn the hinge'],
    ]],
    ['rdl', 'Romanian deadlift', [
        ['Barbell RDL', 'bb', 'kg', 'hm gl', 'lb'],
        ['DB Romanian Deadlift', 'db', 'kg/DB', 'hm gl', 'lb'],
        ['Smith Machine RDL', 'sm', 'kg', 'hm gl', 'lb'],
        ['Stiff-Leg Deadlift', 'bb', 'kg', 'hm', 'gl lb', 'hamstrings'],
        ['Single-Leg RDL', 'db', 'kg/DB', 'hm gl', 'lb', 'one leg, balance'],
        ['Kettlebell Single-Leg RDL', 'kb', 'kg', 'hm gl', 'lb', 'one leg, balance'],
        ['Good Morning', 'bb', 'kg', 'hm lb', 'gl'],
        ['Band Good Morning', 'bn', 'reps/+kg', 'hm lb', 'gl'],
    ]],
    ['hipHinge', 'Swing and pull-through', [
        ['Kettlebell Swing', 'kb', 'kg', 'gl hm', 'ab lb fa', 'power, conditioning'],
        ['Cable Pull-Through', 'cb', 'kg', 'gl hm', ''],
    ]],
    ['backExtension', 'Back extension', [
        ['45° Back Extension', 'bw', 'kg+', 'lb gl', 'hm'],
        ['Hyperextensions', 'bw', 'kg+', 'lb gl', 'hm'],
        ['Single-Leg Back Extension', 'bw', 'kg+', 'gl hm', 'lb', 'glutes'],
        ['Reverse Hyperextension', 'mc', 'kg', 'gl lb', 'hm'],
        ['Superman', 'bw', 'reps/+kg', 'lb', 'gl', 'no equipment'],
    ]],
    // Glutes
    ['hipThrust', 'Hip thrust', [
        ['Barbell Hip Thrust', 'bb', 'kg', 'gl', 'hm'],
        ['Machine Hip Thrust', 'mc', 'kg', 'gl', 'hm'],
        ['Smith Machine Hip Thrust', 'sm', 'kg', 'gl', 'hm'],
        ['DB Hip Thrust', 'db', 'kg/DB', 'gl', 'hm'],
        ['B-Stance Hip Thrust', 'bb', 'kg', 'gl', 'hm', 'mostly one leg'],
        ['Kettlebell Hip Thrust', 'kb', 'kg', 'gl', 'hm'],
        ['Single-Leg Hip Thrust', 'bw', 'reps/+kg', 'gl', 'hm', 'one leg'],
    ]],
    ['gluteBridge', 'Glute bridge', [
        ['Glute Bridge', 'bw', 'reps/+kg', 'gl', 'hm'],
        ['Barbell Glute Bridge', 'bb', 'kg', 'gl', 'hm'],
        ['Banded Glute Bridge', 'bn', 'reps/+kg', 'gl', 'hm', 'outer glutes too'],
        ['Frog Pumps', 'bw', 'reps/+kg', 'gl', 'ad', 'glute squeeze'],
        ['Single-Leg Hamstring Bridge', 'bw', 'reps/+kg', 'hm gl', '', 'hamstrings'],
    ]],
    ['gluteKickback', 'Glute kickback', [
        ['Cable Glute Kickback', 'cb', 'kg/side', 'gl', 'hm'],
        ['Glute Kickback Machine', 'mc', 'kg', 'gl', 'hm'],
        ['Banded Kickback', 'bn', 'reps/+kg', 'gl', 'hm'],
        ['Donkey Kicks', 'bw', 'reps/+kg', 'gl', 'hm'],
    ]],
    ['abduction', 'Hip abduction', [
        ['Machine Hip Abduction', 'mc', 'kg', 'gl', '', 'glute medius'],
        ['Cable Hip Abduction', 'cb', 'kg/side', 'gl', '', 'glute medius'],
        ['Glute Medius Kickback', 'cb', 'kg/side', 'gl', '', 'glute medius'],
        ['Seated Band Abduction', 'bn', 'reps/+kg', 'gl', ''],
        ['Lateral Band Walk', 'bn', 'reps/+kg', 'gl', 'qd', 'knee control'],
        ['Side-Lying Hip Abduction', 'bw', 'reps/+kg', 'gl', ''],
        ['Clamshell', 'bn', 'reps/+kg', 'gl', ''],
        ['Fire Hydrant', 'bw', 'reps/+kg', 'gl', ''],
    ]],
    ['adduction', 'Hip adduction', [
        ['Machine Hip Adduction', 'mc', 'kg', 'ad', ''],
        ['Cable Hip Adduction', 'cb', 'kg/side', 'ad', ''],
        ['Copenhagen Plank', 'bw', 'reps/+kg', 'ad', 'ob ab', 'groin strength'],
        ['Side-Lying Adduction', 'bw', 'reps/+kg', 'ad', ''],
    ]],
    // Quads and squats
    ['squat', 'Squat', [
        ['Barbell Back Squat', 'bb', 'kg', 'qd gl', 'ad lb ab'],
        ['Barbell Front Squat', 'bb', 'kg', 'qd', 'gl ab ub', 'quads, upright'],
        ['Smith Machine Squat', 'sm', 'kg', 'qd gl', 'ad'],
        ['Barbell Box Squat', 'bb', 'kg', 'qd gl', 'ad'],
        ['Pause Squat', 'bb', 'kg', 'qd gl', 'ad', 'strength out of the hole'],
        ['Safety-Bar Squat', 'bb', 'kg', 'qd gl', 'ub lb', 'easier on the shoulders'],
        ['Zercher Squat', 'bb', 'kg', 'qd gl', 'ab ub'],
        ['Belt Squat', 'mc', 'kg', 'qd gl', 'ad', 'no load on the spine'],
        ['Bodyweight Squat', 'bw', 'reps/+kg', 'qd gl', 'ad'],
        ['Jump Squat', 'bw', 'reps/+kg', 'qd gl', 'cf', 'power'],
    ]],
    ['gobletSquat', 'Goblet squat', [
        ['Goblet Squat', 'db', 'kg/DB', 'qd gl', 'ad ab'],
        ['Goblet Box Squat', 'db', 'kg/DB', 'qd gl', 'ad'],
        ['Heel-Elevated Goblet Squat', 'db', 'kg/DB', 'qd', 'gl', 'quads'],
        ['Kettlebell Goblet Squat', 'kb', 'kg', 'qd gl', 'ad ab'],
        ['Sumo Squat', 'db', 'kg/DB', 'ad gl qd', '', 'inner thighs'],
    ]],
    ['machineSquat', 'Leg press and machine squat', [
        ['Leg Press', 'mc', 'kg', 'qd gl', 'ad'],
        ['Hack Squat', 'mc', 'kg', 'qd', 'gl ad'],
        ['Pendulum Squat', 'mc', 'kg', 'qd', 'gl'],
        ['V-Squat', 'mc', 'kg', 'qd', 'gl'],
        ['Single-Leg Press', 'mc', 'kg', 'qd gl', '', 'one leg'],
    ]],
    ['quadIsolation', 'Leg extension', [
        ['Leg Extension', 'mc', 'kg', 'qd', ''],
        ['Single-Leg Extension', 'mc', 'kg', 'qd', ''],
        ['Sissy Squat', 'bw', 'reps/+kg', 'qd', '', 'quads, knees forward'],
        ['Spanish Squat', 'bn', 'reps/+kg', 'qd', 'gl', 'knee-friendly'],
        ['Wall Sit', 'bw', 'reps/+kg', 'qd', 'gl'],
    ]],
    ['splitSquat', 'Split squat and lunge', [
        ['Bulgarian Split Squat', 'db', 'kg/DB', 'qd gl', 'ad'],
        ['Static Split Squat', 'db', 'kg/DB', 'qd gl', 'ad'],
        ['Reverse Lunge', 'db', 'kg/DB', 'gl qd', 'ad hm', 'glutes, easy on knees'],
        ['Walking Lunge', 'db', 'kg/DB', 'qd gl', 'ad hm'],
        ['Forward Lunge', 'db', 'kg/DB', 'qd gl', 'ad'],
        ['Barbell Lunge', 'bb', 'kg', 'qd gl', 'ad hm'],
        ['Goblet Reverse Lunge', 'db', 'kg/DB', 'gl qd', 'ad ab'],
        ['Smith Split Squat', 'sm', 'kg', 'qd gl', 'ad'],
        ['Smith Reverse Lunge', 'sm', 'kg', 'gl qd', 'ad hm'],
        ['Front-Foot-Elevated Split Squat', 'db', 'kg/DB', 'qd gl', 'ad', 'deeper'],
        ['Curtsy Lunge', 'db', 'kg/DB', 'gl qd', 'ad', 'outer glutes'],
        ['Lateral Lunge', 'db', 'kg/DB', 'ad qd gl', '', 'inner thighs'],
        ['Cossack Squat', 'bw', 'reps/+kg', 'ad qd', 'gl'],
        ['Assisted Pistol Squat', 'bw', 'reps/+kg', 'qd gl', 'ab', 'one leg, hold support'],
    ]],
    ['stepUp', 'Step-up', [
        ['DB Step-Up', 'db', 'kg/DB', 'qd gl', 'cf'],
        ['Step-Up, 3-Second Lowering', 'db', 'kg/DB', 'qd gl', 'cf', 'knee control'],
        ['Barbell Step-Up', 'bb', 'kg', 'qd gl', 'cf'],
    ]],
    // Hamstrings
    ['legCurl', 'Leg curl', [
        ['Lying Leg Curl', 'mc', 'kg', 'hm', 'cf'],
        ['Seated Leg Curl', 'mc', 'kg', 'hm', '', 'long stretch'],
        ['Single-Leg Lying Curl', 'mc', 'kg', 'hm', 'cf'],
        ['Standing Single-Leg Curl', 'mc', 'kg', 'hm', ''],
        ['Nordic Curl', 'bw', 'reps/+kg', 'hm', 'gl', 'hard, slow lowering'],
        ['Glute-Ham Raise', 'bw', 'reps/+kg', 'hm', 'gl lb'],
        ['Stability Ball Leg Curl', 'bw', 'reps/+kg', 'hm', 'gl'],
        ['Slider Leg Curl', 'bw', 'reps/+kg', 'hm', 'gl', 'towel on a smooth floor'],
        ['Band Leg Curl', 'bn', 'reps/+kg', 'hm', ''],
    ]],
    // Calves
    ['calfRaise', 'Calf raise', [
        ['Standing Calf Raise Machine', 'mc', 'kg', 'cf', ''],
        ['Seated Calf Raise', 'mc', 'kg', 'cf', '', 'soleus, knees bent'],
        ['Leg Press Calf Raise', 'mc', 'kg', 'cf', ''],
        ['Single-Leg Calf Raise', 'db', 'kg/DB', 'cf', ''],
        ['Smith Machine Calf Raise', 'sm', 'kg', 'cf', ''],
        ['Donkey Calf Raise', 'mc', 'kg', 'cf', '', 'long stretch'],
        ['Bodyweight Calf Raise', 'bw', 'reps/+kg', 'cf', '', 'on a step'],
        ['Seated DB Calf Raise', 'db', 'kg/DB', 'cf', '', 'soleus'],
        ['Hack-Squat Calf Raise', 'mc', 'kg', 'cf', ''],
    ]],
    // Abs and core
    ['crunch', 'Crunch', [
        ['Cable Crunch', 'cb', 'kg', 'ab', 'ob'],
        ['Machine Crunch', 'mc', 'kg', 'ab', 'ob'],
        ['Crunch', 'bw', 'reps/+kg', 'ab', ''],
        ['Decline Crunch', 'bw', 'reps/+kg', 'ab', 'ob'],
        ['Weighted Sit-Up', 'bw', 'reps/+kg', 'ab', 'ob'],
        ['Bicycle Crunch', 'bw', 'reps/+kg', 'ob ab', '', 'obliques'],
        ['Cable Oblique Crunch', 'cb', 'kg/side', 'ob', 'ab', 'obliques'],
        ['V-Up', 'bw', 'reps/+kg', 'ab', 'ob'],
    ]],
    ['legRaise', 'Leg raise', [
        ['Hanging Knee Raise', 'bw', 'reps/+kg', 'ab', 'fa'],
        ['Hanging Leg Raise', 'bw', 'reps/+kg', 'ab', 'fa ob'],
        ["Captain's Chair Knee Raise", 'bw', 'reps/+kg', 'ab', ''],
        ['Reverse Crunch', 'bw', 'reps/+kg', 'ab', '', 'lower abs'],
        ['Reverse Incline Crunch', 'bw', 'reps/+kg', 'ab', ''],
        ['Lying Leg Raise', 'bw', 'reps/+kg', 'ab', ''],
        ['Hanging Oblique Knee Raise', 'bw', 'reps/+kg', 'ob ab', 'fa', 'obliques'],
        ['Toes-to-Bar', 'bw', 'reps/+kg', 'ab', 'fa ub', 'hard'],
    ]],
    ['plank', 'Plank and hold', [
        ['Plank', 'bw', 'reps/+kg', 'ab', 'ob sh gl'],
        ['Side Plank', 'bw', 'reps/+kg', 'ob', 'ab gl', 'obliques'],
        ['RKC Plank', 'bw', 'reps/+kg', 'ab', 'ob gl', 'full-body squeeze, short'],
        ['Hollow Hold', 'bw', 'reps/+kg', 'ab', ''],
    ]],
    ['coreStability', 'Rollout and stability', [
        ['Ab Wheel Rollout', 'bw', 'reps/+kg', 'ab', 'ob ub'],
        ['Kneeling Ab Wheel Rollout', 'bw', 'reps/+kg', 'ab', 'ob', 'easier'],
        ['Dead Bug', 'bw', 'reps/+kg', 'ab', ''],
        ['Bird Dog', 'bw', 'reps/+kg', 'lb ab', 'gl'],
    ]],
    ['rotation', 'Anti-rotation and rotation', [
        ['Pallof Press', 'cb', 'kg', 'ob ab', '', 'resist the twist'],
        ['Band Pallof Press', 'bn', 'reps/+kg', 'ob ab', '', 'resist the twist'],
        ['Cable Woodchop', 'cb', 'kg/side', 'ob', 'ab sh'],
        ['Landmine Rotation', 'bb', 'kg', 'ob', 'ab sh'],
        ['Russian Twist', 'bw', 'reps/+kg', 'ob', 'ab'],
    ]],
];

// Flat list: [name, equipment, unit, main, supporting, family, focus]
const LIBRARY = LIBRARY_FAMILIES.flatMap(([family, , list]) => list.map(([name, eq, unit, main, extra, focus]) => [name, eq, unit, main, extra, family, focus || '']));
const FAMILY_NAMES = Object.fromEntries(LIBRARY_FAMILIES.map(([id, name]) => [id, name]));

// Held for time, not counted in reps
const HOLD_EXERCISE = /plank|hollow hold|wall sit|dead hang/i;

const LIBRARY_BY_NAME = new Map(LIBRARY.map(([name, equipment, unit, main, extra, family, focus]) => [name, {
    name, equipment, unit, family, focus,
    main: main.split(' ').filter(Boolean),
    extra: extra.split(' ').filter(Boolean),
}]));

// Muscle names used in the exercise guide's text, mapped to groups (for exercises not in the library)
const GUIDE_MUSCLE_GROUPS = {
    Quads: ['qd'], Glutes: ['gl'], Adductors: ['ad'], Core: ['ab', 'ob'], Hamstrings: ['hm'], 'Lower back': ['lb'], 'Upper back': ['ub'],
    Forearms: ['fa'], Chest: ['ch'], Triceps: ['tr'], 'Front delts': ['sh'], 'Upper chest': ['ch'], 'Side delts': ['sh'], Traps: ['tp'],
    Lats: ['ub'], Biceps: ['bi'], 'Rear delts': ['sh'], Calves: ['cf'], Abs: ['ab'], Obliques: ['ob'], 'Glute medius': ['gl'], 'Rotator cuff': ['sh'],
};

// The muscles an exercise trains: { main: [group ids], extra: [group ids] }
function exerciseMuscles(name) {
    const entry = LIBRARY_BY_NAME.get(name);
    if (entry) return { main: entry.main, extra: entry.extra.filter(g => !entry.main.includes(g)) };
    const text = GUIDE_TEXT[guideMove(name)];
    if (!text) return { main: [], extra: [] };
    const groups = list => [...new Set(list.flatMap(m => GUIDE_MUSCLE_GROUPS[m] || []))];
    const main = groups(text.muscles[0]);
    return { main, extra: groups(text.muscles[1]).filter(g => !main.includes(g)) };
}

function muscleGroupName(id) {
    return (MUSCLE_GROUPS.find(g => g.id === id) || {}).name || id;
}

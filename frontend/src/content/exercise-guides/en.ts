import type { ExerciseGuideContent } from './types';

export const EXERCISE_GUIDES_EN: Record<string, ExerciseGuideContent> = {
  'bench press': {
    primaryMuscles: ['Chest'],
    secondaryMuscles: ['Front Delts', 'Triceps'],
    steps: [
      'Lie back with feet planted firmly, shoulder blades squeezed together and down.',
      'Lower the bar under control to your mid-chest with elbows around 45°.',
      'Press the bar up and slightly back until arms are extended without losing upper-back tension.',
    ],
    tips: [
      'Keep wrists stacked directly above your elbows throughout the press.',
      'Take a steady breath at the top and brace your core before lowering.',
    ],
  },
  'incline bench press': {
    primaryMuscles: ['Upper Chest'],
    secondaryMuscles: ['Front Delts', 'Triceps'],
    steps: [
      'Set the bench to 30–45°, plant your feet, and pin shoulder blades back.',
      'Lower the bar smoothly to your upper chest just below the collarbone.',
      'Drive the bar straight up over your shoulders while keeping chest lifted.',
    ],
    tips: [
      'Avoid setting the bench too steep, which shifts focus away from upper chest.',
      'Control the bottom pause briefly before pressing up.',
    ],
  },
  'dumbbell press': {
    primaryMuscles: ['Chest'],
    secondaryMuscles: ['Front Delts', 'Triceps'],
    steps: [
      'Sit on the bench with dumbbells on your thighs, then kick them up as you lie back.',
      'Lower the dumbbells outside your chest until elbows dip slightly below bench level.',
      'Press up and slightly inward without clanging the weights at the top.',
    ],
    tips: [
      'Keep forearms vertical at the bottom for strong pressing leverage.',
      'Use a gentle 45° elbow angle to protect your shoulders.',
    ],
  },
  'incline dumbbell press': {
    primaryMuscles: ['Upper Chest'],
    secondaryMuscles: ['Front Delts', 'Triceps'],
    steps: [
      'Set the bench to 30°, retract your shoulder blades, and hold dumbbells above your shoulders.',
      'Lower with control until the weights sit just outside your upper chest.',
      'Press smoothly back up, keeping tension on your upper pecs.',
    ],
    tips: [
      'Keep glutes and upper back glued to the pad the entire set.',
      'Stop slightly short of banging the dumbbells together at lockout.',
    ],
  },
  'chest press machine': {
    primaryMuscles: ['Chest'],
    secondaryMuscles: ['Front Delts', 'Triceps'],
    steps: [
      'Adjust seat height so the handles line up with the middle of your chest.',
      'Keep shoulder blades pinned to the pad and press forward smoothly.',
      'Return slowly until your chest feels a light stretch, stopping before the stack slams.',
    ],
    tips: [
      'Focus on squeezing your chest rather than locking out aggressively.',
      'Keep your head relaxed against the backrest.',
    ],
  },
  dip: {
    primaryMuscles: ['Chest', 'Triceps'],
    secondaryMuscles: ['Front Delts'],
    steps: [
      'Grip the parallel bars securely with shoulders depressed away from your ears.',
      'Lean slightly forward and lower until your upper arms are roughly parallel to the floor.',
      'Press back up cleanly without swinging your legs.',
    ],
    tips: [
      'A slight forward torso lean emphasizes chest; staying upright emphasizes triceps.',
      'Stop earlier if you feel any pinching in the front of your shoulder.',
    ],
  },
  'cable fly': {
    primaryMuscles: ['Chest'],
    secondaryMuscles: ['Front Delts'],
    steps: [
      'Stand staggered between the pulleys with a soft bend in your elbows.',
      'Sweep your hands forward and together in a wide hugging arc.',
      'Open your arms back slowly until you feel a controlled chest stretch.',
    ],
    tips: [
      'Lock in the elbow angle so the movement comes from your chest, not triceps.',
      'Pause for one second at the peak contraction.',
    ],
  },
  'dumbbell fly': {
    primaryMuscles: ['Chest'],
    secondaryMuscles: ['Front Delts'],
    steps: [
      'Lie flat holding light dumbbells above your chest with palms facing inward.',
      'Open arms out wide with slightly bent elbows until you feel a deep stretch.',
      'Squeeze your chest to bring the weights back together in an arc.',
    ],
    tips: [
      'Use moderate weight to protect shoulder joints at the stretched bottom.',
      'Imagine hugging a large tree barrel on the way up.',
    ],
  },
  'incline dumbbell fly': {
    primaryMuscles: ['Upper Chest'],
    secondaryMuscles: ['Front Delts'],
    steps: [
      'Set the bench to 30° and hold dumbbells directly above your upper chest.',
      'Lower your arms out wide with a consistent soft elbow bend.',
      'Arc the dumbbells back up while squeezing the upper pecs together.',
    ],
    tips: [
      'Keep shoulders pulled down into the bench throughout the stretch.',
      'Move slowly on the eccentric to maximize muscle tension.',
    ],
  },
  'pec fly': {
    primaryMuscles: ['Chest'],
    secondaryMuscles: ['Front Delts'],
    steps: [
      'Adjust the seat so handles sit at mid-chest level with elbows softly bent.',
      'Bring both handles smoothly together directly in front of your chest.',
      'Return slowly to the starting stretch without losing shoulder posture.',
    ],
    tips: [
      'Hold peak contraction for a beat before reversing.',
      'Do not let the arms drift behind your shoulder line.',
    ],
  },
  'push-up': {
    primaryMuscles: ['Chest'],
    secondaryMuscles: ['Triceps', 'Front Delts', 'Core'],
    steps: [
      'Start in a rigid plank with hands slightly wider than shoulder-width.',
      'Lower your chest smoothly toward the floor with elbows angled around 45°.',
      'Push through your palms until arms extend while keeping hips level.',
    ],
    tips: [
      'Squeeze glutes and abs so your lower back does not sag.',
      'Keep your gaze slightly ahead of your fingertips for neutral neck alignment.',
    ],
  },
  deadlift: {
    primaryMuscles: ['Posterior Chain', 'Glutes', 'Hamstrings'],
    secondaryMuscles: ['Lower Back', 'Upper Back', 'Forearms'],
    steps: [
      'Stand with midfoot under the bar, grip just outside your knees, and flatten your back.',
      'Pull slack out of the bar, brace your core, and drive the floor away with your legs.',
      'Stand tall by squeezing glutes at the top, then hinge hips back to lower cleanly.',
    ],
    tips: [
      'Keep the bar skimming close to your shins and thighs the entire lift.',
      'Avoid hyperextending your lower back at lockout.',
    ],
  },
  'barbell row': {
    primaryMuscles: ['Upper Back', 'Lats'],
    secondaryMuscles: ['Biceps', 'Rear Delts', 'Core'],
    steps: [
      'Hinge forward to roughly 45° with a flat back and bar hanging beneath shoulders.',
      'Pull the bar toward your lower chest or upper abs by driving elbows back.',
      'Lower the bar smoothly until arms fully extend without rounding your spine.',
    ],
    tips: [
      'Keep your torso angle steady instead of heaving with your hips.',
      'Lead the pull with your elbows and squeeze shoulder blades together.',
    ],
  },
  'seated cable row': {
    primaryMuscles: ['Mid Back', 'Lats'],
    secondaryMuscles: ['Biceps', 'Rear Delts'],
    steps: [
      'Sit tall with knees slightly bent and chest lifted, grasping the handle.',
      'Pull the handle to your lower ribs while squeezing your shoulder blades together.',
      'Extend arms forward slowly to feel a gentle stretch in your upper back.',
    ],
    tips: [
      'Keep your lower back upright rather than rocking backward.',
      'Drop your shoulders away from your ears throughout each rep.',
    ],
  },
  'dumbbell row': {
    primaryMuscles: ['Lats', 'Mid Back'],
    secondaryMuscles: ['Biceps', 'Rear Delts', 'Core'],
    steps: [
      'Support one hand and knee on a bench with a flat, level spine.',
      'Row the dumbbell back toward your hip pocket in a smooth arc.',
      'Lower fully under control to let the lat stretch before the next rep.',
    ],
    tips: [
      'Pull toward your hip rather than straight up toward your shoulder.',
      'Resist twisting your torso at the top of each rep.',
    ],
  },
  'mid row': {
    primaryMuscles: ['Mid Back', 'Upper Back'],
    secondaryMuscles: ['Lats', 'Rear Delts', 'Biceps'],
    steps: [
      'Set the seat and chest pad so the handles sit at mid-torso height with arms extended.',
      'Pull the handles back toward your lower chest while driving elbows behind your ribs.',
      'Squeeze your shoulder blades together briefly, then return slowly to a full stretch.',
    ],
    tips: [
      'Avoid shrugging your shoulders upward or craning your neck forward as you pull.',
      'Keep your chest glued to the pad so your mid back does the work without momentum.',
    ],
  },
  'chest-supported row': {
    primaryMuscles: ['Mid Back', 'Upper Back'],
    secondaryMuscles: ['Lats', 'Rear Delts', 'Biceps'],
    steps: [
      'Lie chest-down on an incline bench set around 30–45° with feet braced firmly on the floor.',
      'Row the dumbbells or handles up toward your lower ribs while squeezing your shoulder blades together.',
      'Lower slowly until arms fully extend and your upper back stretches with control.',
    ],
    tips: [
      'Avoid lifting your chest off the pad to heave extra weight up.',
      'Keep your neck neutral and pull with your elbows rather than curling with your wrists.',
    ],
  },
  'pull-up': {
    primaryMuscles: ['Lats'],
    secondaryMuscles: ['Upper Back', 'Biceps', 'Core'],
    steps: [
      'Hang from the bar slightly wider than shoulders and depress your shoulder blades.',
      'Drive elbows down toward your ribs to pull your chin above the bar.',
      'Lower slowly back to a controlled hang before starting the next rep.',
    ],
    tips: [
      'Keep ribs tucked and core engaged to prevent swinging.',
      'Start every rep from a strong scapular pull rather than jerking upward.',
    ],
  },
  'chin-up': {
    primaryMuscles: ['Lats', 'Biceps'],
    secondaryMuscles: ['Upper Back', 'Forearms', 'Core'],
    steps: [
      'Hang from the bar with an underhand grip around shoulder-width and shoulders pulled down.',
      'Drive elbows down and slightly forward to pull your chin cleanly above the bar.',
      'Lower slowly back to a full, controlled hang before starting the next rep.',
    ],
    tips: [
      'Avoid kicking your legs or craning your chin up to fake the top of the rep.',
      'Keep your chest lifted toward the bar to keep tension on both lats and biceps.',
    ],
  },
  'lat pulldown': {
    primaryMuscles: ['Lats'],
    secondaryMuscles: ['Biceps', 'Upper Back'],
    steps: [
      'Secure your thighs under the pad and grip the bar wider than shoulder-width.',
      'Pull the bar down to your upper chest with elbows driving straight down.',
      'Return the bar smoothly overhead until your lats stretch fully.',
    ],
    tips: [
      'Keep your chest proud with only a slight backward lean.',
      'Think of pulling your elbows into your back pockets.',
    ],
  },
  'face pull': {
    primaryMuscles: ['Rear Delts', 'Upper Back'],
    secondaryMuscles: ['Rotator Cuff'],
    steps: [
      'Set the rope pulley near eye level and grab with thumbs pointing back.',
      'Pull the rope toward your forehead while flaring elbows high and wide.',
      'Finish with forearms vertical and a brief squeeze between shoulder blades.',
    ],
    tips: [
      'Keep weight light to focus on posture and external shoulder rotation.',
      'Avoid shrugging or arching your lower back to finish the rep.',
    ],
  },
  squat: {
    primaryMuscles: ['Quads', 'Glutes'],
    secondaryMuscles: ['Hamstrings', 'Core', 'Lower Back'],
    steps: [
      'Stand about shoulder-width apart with toes slightly turned out and core braced.',
      'Sit hips back and down while tracking knees in line with your toes.',
      'Drive firmly through mid-foot to stand back up while keeping chest proud.',
    ],
    tips: [
      'Keep heels grounded firmly throughout the entire squat.',
      'Only go as deep as you can maintain a neutral spine.',
    ],
  },
  'smith machine squat': {
    primaryMuscles: ['Quads', 'Glutes'],
    secondaryMuscles: ['Hamstrings', 'Core'],
    steps: [
      'Set the bar on your upper traps, unhook the safeties, and place feet slightly forward of the bar path.',
      'Lower under control with your torso upright and knees tracking smoothly in line with your toes.',
      'Drive firmly through your midfoot to stand back up without aggressively locking your knees.',
    ],
    tips: [
      'Placing your feet directly under the bar can strain your lower back on a fixed track.',
      'Avoid bouncing out of the bottom or letting your heels lift off the floor.',
    ],
  },
  'leg press': {
    primaryMuscles: ['Quads', 'Glutes'],
    secondaryMuscles: ['Hamstrings'],
    steps: [
      'Place feet shoulder-width on the sled and release the safety locks.',
      'Lower the platform slowly until knees reach around 90° without lifting your hips.',
      'Press up through mid-foot, stopping just short of harshly locking knees.',
    ],
    tips: [
      'Keep your lower back pressed flat against the seat pad at all times.',
      'Slightly higher foot placement recruits more glutes and hamstrings.',
    ],
  },
  'bulgarian split squat': {
    primaryMuscles: ['Quads', 'Glutes'],
    secondaryMuscles: ['Core', 'Hamstrings'],
    steps: [
      'Rest your back foot on a bench and step the front foot forward for balance.',
      'Lower straight down until your back knee hovers gently near the floor.',
      'Drive through the front foot to return up while keeping hips square.',
    ],
    tips: [
      'A slight forward torso lean increases glute engagement.',
      'Keep your front knee aligned over your toes on every rep.',
    ],
  },
  'romanian deadlift': {
    primaryMuscles: ['Hamstrings', 'Glutes'],
    secondaryMuscles: ['Lower Back', 'Upper Back'],
    steps: [
      'Hold the bar at hip height with soft knees and shoulders locked back.',
      'Push hips straight backward while sliding the bar close down your thighs.',
      'Stop once you feel a deep hamstring stretch, then drive hips forward to stand.',
    ],
    tips: [
      'Keep the movement a hip hinge rather than bending into a squat.',
      'Keep your neck neutral by looking down along the floor ahead of you.',
    ],
  },
  'leg extension': {
    primaryMuscles: ['Quads'],
    secondaryMuscles: [],
    steps: [
      'Align your knees with the machine pivot and set the pad above your ankles.',
      'Extend both legs smoothly until knees are nearly straight.',
      'Pause briefly at the top, then lower slowly with full control.',
    ],
    tips: [
      'Hold the side handles lightly to keep your hips firmly seated.',
      'Control the lowering phase to keep constant tension on the quads.',
    ],
  },
  'leg curl': {
    primaryMuscles: ['Hamstrings'],
    secondaryMuscles: ['Calves'],
    steps: [
      'Align knees with the pivot point and place the pad behind your lower calves.',
      'Curl your heels toward your glutes smoothly without lifting your hips.',
      'Extend back slowly until legs are nearly straight under tension.',
    ],
    tips: [
      'Keep your pelvis pressed down firmly into the pad.',
      'Avoid letting the weight stack bounce at the bottom.',
    ],
  },
  'calf raise': {
    primaryMuscles: ['Calves'],
    secondaryMuscles: [],
    steps: [
      'Stand with the balls of your feet on the edge and heels slightly lowered.',
      'Drive smoothly up onto your toes as high as possible.',
      'Pause at the top, then lower slowly into a full stretch.',
    ],
    tips: [
      'Slow down each rep — bouncing uses tendon elasticity instead of muscle.',
      'Keep ankles aligned straight rather than rolling outward.',
    ],
  },
  'overhead press': {
    primaryMuscles: ['Shoulders'],
    secondaryMuscles: ['Triceps', 'Upper Chest', 'Core'],
    steps: [
      'Unrack the bar at collarbone level with elbows tucked slightly forward.',
      'Brace abs and glutes, then press straight up past your face.',
      'Lock out overhead with biceps near your ears and lower cleanly.',
    ],
    tips: [
      'Move your head slightly back as the bar passes, then push it through at the top.',
      'Keep your ribs stacked over your pelvis to avoid lower-back arching.',
    ],
  },
  'dumbbell shoulder press': {
    primaryMuscles: ['Shoulders'],
    secondaryMuscles: ['Triceps', 'Core'],
    steps: [
      'Sit tall with dumbbells at ear height and elbows slightly in front of shoulders.',
      'Press both weights smoothly overhead without arching your lower back.',
      'Lower slowly back down to ear level under full control.',
    ],
    tips: [
      'Pressing in the scapular plane (slightly forward) feels smoother on shoulders.',
      'Keep feet planted firmly for a solid base.',
    ],
  },
  'lateral raise': {
    primaryMuscles: ['Side Delts'],
    secondaryMuscles: ['Upper Traps'],
    steps: [
      'Stand tall with light dumbbells at your sides and a slight elbow bend.',
      'Sweep arms out to the sides until hands reach shoulder height.',
      'Lower slowly to keep tension on the side delts.',
    ],
    tips: [
      'Lead with your elbows and avoid shrugging your traps upward.',
      'Keep wrists neutral or slightly tilted down — no heavy swinging.',
    ],
  },
  'rear delt fly': {
    primaryMuscles: ['Rear Delts'],
    secondaryMuscles: ['Upper Back'],
    steps: [
      'Hinge forward with a flat back and dumbbells hanging under your chest.',
      'Open your arms wide to shoulder height using the backs of your shoulders.',
      'Lower with control without swinging your torso.',
    ],
    tips: [
      'Use light weights so your rear delts stay isolated.',
      'Think of pushing your wrists outward away from your body.',
    ],
  },
  'barbell curl': {
    primaryMuscles: ['Biceps'],
    secondaryMuscles: ['Forearms'],
    steps: [
      'Stand tall holding the bar with hands shoulder-width and elbows pinned near sides.',
      'Curl the bar smoothly upward without swinging your hips or torso.',
      'Squeeze biceps at the top and lower all the way down slowly.',
    ],
    tips: [
      'Keep your elbows from drifting forward during the lift.',
      'Resist the urge to use momentum on the last couple of reps.',
    ],
  },
  'dumbbell curl': {
    primaryMuscles: ['Biceps'],
    secondaryMuscles: ['Forearms'],
    steps: [
      'Hold dumbbells at your sides with arms straight and shoulders relaxed.',
      'Curl up while rotating palms upward to face your shoulders.',
      'Lower slowly back to full extension before starting the next rep.',
    ],
    tips: [
      'Keep your upper arms quiet so the biceps do all the work.',
      'Alternate arms if it helps you focus on clean form.',
    ],
  },
  'incline dumbbell curl': {
    primaryMuscles: ['Biceps'],
    secondaryMuscles: ['Forearms'],
    steps: [
      'Set the bench to 45–60°, rest your upper back and head against the pad, and let arms hang straight down.',
      'Curl both dumbbells smoothly upward while keeping elbows pinned behind your torso.',
      'Lower slowly until your arms reach a full stretch at the bottom without losing shoulder control.',
    ],
    tips: [
      'Avoid swinging your elbows forward — that turns it into a standard curl and reduces the stretch.',
      'Use a lighter weight than standing curls to keep tension strictly on the biceps long head.',
    ],
  },
  'hammer curl': {
    primaryMuscles: ['Brachialis', 'Biceps'],
    secondaryMuscles: ['Forearms'],
    steps: [
      'Hold dumbbells at your sides with a neutral grip (palms facing your body).',
      'Curl weights straight up toward your shoulders while keeping wrists neutral.',
      'Lower smoothly back down without swinging your shoulders.',
    ],
    tips: [
      'Keeping thumbs pointed up builds thick brachialis and forearm strength.',
      'Pause briefly at the top of each rep for extra control.',
    ],
  },
  'triceps pushdown': {
    primaryMuscles: ['Triceps'],
    secondaryMuscles: [],
    steps: [
      'Stand tall at the cable with elbows tucked tightly against your sides.',
      'Press the handle straight down until arms extend fully.',
      'Return forearms slowly to roughly 90° without flaring elbows.',
    ],
    tips: [
      'Lock your shoulder joints in place so only your elbows hinge.',
      'Pause and squeeze your triceps at the bottom of every rep.',
    ],
  },
  'skull crusher': {
    primaryMuscles: ['Triceps'],
    secondaryMuscles: [],
    steps: [
      'Lie flat on a bench holding the bar or dumbbells above your shoulders.',
      'Bend only at the elbows to lower the weight smoothly toward your forehead.',
      'Extend back up cleanly while keeping upper arms angled steady.',
    ],
    tips: [
      'Keep elbows pointing toward the ceiling rather than flaring wide.',
      'Use smooth, controlled reps to keep elbow joints happy.',
    ],
  },
  plank: {
    primaryMuscles: ['Core'],
    secondaryMuscles: ['Shoulders', 'Glutes'],
    steps: [
      'Support yourself on forearms and toes with elbows directly under shoulders.',
      'Brace your abs and squeeze glutes to form a straight line head to heels.',
      'Hold steady while breathing smoothly through your nose and mouth.',
    ],
    tips: [
      'Do not let your hips sag down or pike too high.',
      'Quality tension for 30–60 seconds beats sloppy long holds.',
    ],
  },
  'ab wheel rollout': {
    primaryMuscles: ['Core'],
    secondaryMuscles: ['Lats', 'Shoulders'],
    steps: [
      'Kneel behind the wheel with arms straight and abs braced tightly.',
      'Roll forward slowly while keeping your pelvis slightly tucked.',
      'Pull back with your core before your lower back begins to arch.',
    ],
    tips: [
      'Limit range at first — only roll out as far as your abs stay solid.',
      'Round your upper back slightly before rolling to protect your spine.',
    ],
  },
  'hanging leg raise': {
    primaryMuscles: ['Lower Abs', 'Core'],
    secondaryMuscles: ['Forearms', 'Hip Flexors'],
    steps: [
      'Hang from the bar with shoulders engaged and body still.',
      'Curl your pelvis upward as you raise knees or straight legs toward your chest.',
      'Lower slowly without swinging into the next rep.',
    ],
    tips: [
      'Tucking your pelvis upward targets the abs rather than just hip flexors.',
      'Bend knees slightly if straight-leg raises cause momentum.',
    ],
  },
  crunch: {
    primaryMuscles: ['Abs'],
    secondaryMuscles: [],
    steps: [
      'Lie on your back with knees bent, feet flat, and hands light behind your head.',
      'Curl your ribs toward your hips while pressing your lower back into the floor.',
      'Lower your upper back smoothly without yanking your neck.',
    ],
    tips: [
      'Exhale as you curl up to feel a deeper abdominal contraction.',
      'Focus on small, crisp reps rather than sitting all the way up.',
    ],
  },
  running: {
    primaryMuscles: ['Cardio', 'Legs'],
    secondaryMuscles: ['Core', 'Glutes'],
    steps: [
      'Stand tall with a slight forward lean from the ankles and relaxed shoulders.',
      'Land lightly under your center of mass with a comfortable cadence.',
      'Swing arms smoothly forward and back while keeping breathing rhythmic.',
    ],
    tips: [
      'Keep easy runs genuinely conversational to build aerobic base.',
      'Short, quick steps reduce unnecessary impact on knees.',
    ],
  },
  cycling: {
    primaryMuscles: ['Cardio', 'Quads'],
    secondaryMuscles: ['Glutes', 'Calves'],
    steps: [
      'Set saddle height so your knee retains a slight bend at the bottom of the stroke.',
      'Pedal in smooth full circles rather than stomping straight down.',
      'Keep shoulders relaxed and maintain an even cadence.',
    ],
    tips: [
      'Avoid bouncing in the saddle at high cadences.',
      'Use progressive resistance intervals to challenge stamina.',
    ],
  },
  rowing: {
    primaryMuscles: ['Cardio', 'Back', 'Legs'],
    secondaryMuscles: ['Arms', 'Core'],
    steps: [
      'Push strongly with your legs first while keeping arms straight and back tall.',
      'Lean back slightly and pull the handle to your lower ribs.',
      'Reverse smoothly: extend arms, hinge forward, then bend knees back to the catch.',
    ],
    tips: [
      'Power sequence is Legs → Body → Arms, and recovery is Arms → Body → Legs.',
      'Focus on long, controlled strokes instead of frantic speed.',
    ],
  },
  'stair climber': {
    primaryMuscles: ['Cardio', 'Glutes', 'Quads'],
    secondaryMuscles: ['Calves', 'Core'],
    steps: [
      'Stand upright with light fingertip balance on the handrails.',
      'Place your full foot on each step and drive through your heel.',
      'Keep a steady, repeatable pace throughout your interval.',
    ],
    tips: [
      'Avoid leaning heavy body weight onto the rails — it cuts leg work.',
      'Short, tall posture steps engage glutes effectively.',
    ],
  },
};

export const CATEGORY_FALLBACK_GUIDES_EN: Record<string, ExerciseGuideContent> = {
  chest: {
    primaryMuscles: ['Chest'],
    secondaryMuscles: ['Front Delts', 'Triceps'],
    steps: [
      'Set your shoulder blades back and down to create a stable base.',
      'Lower under control until you feel a comfortable stretch across your chest.',
      'Press or squeeze smoothly back to the start without losing posture.',
    ],
    tips: ['Keep wrists stacked cleanly over your elbows.', 'Stop short of any pinching feeling in your shoulders.'],
  },
  back: {
    primaryMuscles: ['Back'],
    secondaryMuscles: ['Biceps', 'Rear Delts'],
    steps: [
      'Brace your core and keep a neutral, flat spine before pulling.',
      'Drive elbows back or down to squeeze your shoulder blades together.',
      'Return slowly until your back muscles stretch smoothly.',
    ],
    tips: ['Lead with your elbows rather than yanking with your hands.', 'Avoid using momentum from your lower back.'],
  },
  legs: {
    primaryMuscles: ['Legs', 'Glutes'],
    secondaryMuscles: ['Core'],
    steps: [
      'Brace your core and plant your feet solidly before starting each rep.',
      'Lower slowly with knees tracking smoothly in line with your toes.',
      'Drive firmly through your midfoot to return to the start.',
    ],
    tips: ['Keep your heels grounded and spine neutral.', 'Control the bottom transition instead of bouncing.'],
  },
  shoulders: {
    primaryMuscles: ['Shoulders'],
    secondaryMuscles: ['Triceps', 'Upper Back'],
    steps: [
      'Stand or sit tall with ribs tucked and core engaged.',
      'Raise or press smoothly without shrugging toward your ears.',
      'Lower with control to keep tension on the deltoids.',
    ],
    tips: ['Choose manageable weight for clean, pain-free motion.', 'Keep your neck relaxed throughout the set.'],
  },
  arms: {
    primaryMuscles: ['Arms'],
    secondaryMuscles: ['Forearms'],
    steps: [
      'Pin your upper arms steady at your sides or overhead.',
      'Move strictly through the elbow joint with smooth control.',
      'Pause at peak contraction, then return slowly.',
    ],
    tips: [
      'Avoid swinging your torso to finish reps.',
      'Full, clean range builds better strength than heavy cheating.',
    ],
  },
  core: {
    primaryMuscles: ['Core'],
    secondaryMuscles: ['Hip Flexors'],
    steps: [
      'Brace your abs lightly and keep your lower back controlled.',
      'Move deliberately without holding your breath.',
      'Return slowly to keep steady tension across your midsection.',
    ],
    tips: [
      'Focus on crisp pelvic and rib control rather than speed.',
      'Stop the set if your lower back starts taking over.',
    ],
  },
  cardio: {
    primaryMuscles: ['Cardio'],
    secondaryMuscles: ['Legs', 'Core'],
    steps: [
      'Maintain tall posture with relaxed shoulders before picking up pace.',
      'Build gradually into a sustainable rhythm and breathing pattern.',
      'Cool down with a minute or two of easier movement at the end.',
    ],
    tips: ['Prioritize consistency over going all-out too early.', 'Stay hydrated between longer intervals.'],
  },
  other: {
    primaryMuscles: ['Full Body'],
    secondaryMuscles: [],
    steps: [
      'Set a stable stance and brace your core before starting.',
      'Move smoothly through a comfortable, controlled range of motion.',
      'Reset your posture briefly between reps if needed.',
    ],
    tips: [
      'Focus on clean technique before increasing weight.',
      'Listen to your joints and stop if anything feels sharp.',
    ],
  },
};

export const PARTNER_COACH_LINES_EN: Record<string, string> = {
  shiba: "Let's crush {exerciseName}! {partnerName} is cheering you on every rep!",
  bear: 'Plant your feet and power through {exerciseName} — {partnerName} brings the strength!',
  cat: '{exerciseName}? Show me crisp, proud form. {partnerName} is watching closely!',
  fox: 'Smart technique beats brute force on {exerciseName}. {partnerName} has your back!',
  otter: 'Smooth and steady on {exerciseName}! {partnerName} loves the flow!',
  owl: 'Master the form of {exerciseName} with patience and focus — wisdom from {partnerName}.',
};

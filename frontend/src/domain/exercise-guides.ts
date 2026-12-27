import type { PetSpecies } from '@/domain/pet/pet';
import type { SpeechLanguage } from '@/infra/speech';

export type ExerciseGuideContent = {
  primaryMuscles: string[];
  secondaryMuscles: string[];
  steps: string[];
  tips: string[];
};

export type BilingualExerciseGuide = {
  en: ExerciseGuideContent;
  ja: ExerciseGuideContent;
};

export const EXERCISE_GUIDES: Record<string, BilingualExerciseGuide> = {
  'bench press': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋'],
      secondaryMuscles: ['三角筋前部', '上腕三頭筋'],
      steps: [
        'ベンチに仰向けになり、足を床にしっかり踏ん張って肩甲骨を寄せて下げる。',
        '脇を約45度に開き、コントロールしながらバーを胸の中央へ下ろす。',
        '背中の張りを保ったまま、バーをやや頭側へ押し上げる。',
      ],
      tips: [
        '手首が肘の真上に来るようにグリップを安定させる。',
        '下ろす前に息を吸って体幹を固めると軌道が安定する。',
      ],
    },
  },
  'incline bench press': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋上部'],
      secondaryMuscles: ['三角筋前部', '上腕三頭筋'],
      steps: [
        'ベンチを30〜45度に設定し、足を固定して肩甲骨を寄せて下げる。',
        '鎖骨の少し下（胸の上部）へバーを丁寧に下ろす。',
        '胸を張ったまま肩の真上に向かって押し上げる。',
      ],
      tips: [
        '角度を高くしすぎると肩への負担が増えるため注意する。',
        'ボトムで一瞬コントロールして反動を使わず押し上げる。',
      ],
    },
  },
  'dumbbell press': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋'],
      secondaryMuscles: ['三角筋前部', '上腕三頭筋'],
      steps: [
        'ダンベルを太ももに乗せて仰向けになり、胸の上で構える。',
        '胸の外側へゆっくり下ろし、肘がベンチの少し下まで来るようストレッチする。',
        'ダンベル同士をぶつけないようにやや内側へ弧を描きながら押し上げる。',
      ],
      tips: [
        'ボトムで前腕が床と垂直になる位置を意識する。',
        '脇は開きすぎず約45度に保って肩を守る。',
      ],
    },
  },
  'incline dumbbell press': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋上部'],
      secondaryMuscles: ['三角筋前部', '上腕三頭筋'],
      steps: [
        'ベンチを30度に設定し、肩甲骨を寄せて肩の真上にダンベルを構える。',
        '胸の上部の外側までゆっくり下ろしてストレッチを感じる。',
        '大胸筋上部の緊張を抜かないように押し上げる。',
      ],
      tips: [
        'お尻と背中がベンチから浮かないように意識する。',
        'トップでダンベルをぶつけず、負荷を逃がさない。',
      ],
    },
  },
  'chest press machine': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋'],
      secondaryMuscles: ['三角筋前部', '上腕三頭筋'],
      steps: [
        'グリップが胸の中央に来るようにシートの高さを調整する。',
        '肩甲骨を背もたれに固定したまま、前方へ滑らかに押し出す。',
        'ウェイトがぶつかる手前までゆっくり戻して胸をストレッチする。',
      ],
      tips: [
        '肘を完全に伸ばし切るより、胸の収縮を意識して止める。',
        '頭を無理に前に出さず背もたれにつけておく。',
      ],
    },
  },
  dip: {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋', '上腕三頭筋'],
      secondaryMuscles: ['三角筋前部'],
      steps: [
        'パラレルバーをしっかり握り、肩がすくまないよう下に落とす。',
        '上体を少し前傾させ、上腕が床とほぼ平行になるまで下ろす。',
        '脚を振らないようにコントロールして体を押し上げる。',
      ],
      tips: [
        '前傾を強めると胸、上体を起こすと三頭筋に効きやすい。',
        '肩の前側に違和感があれば無理に深く下ろしすぎない。',
      ],
    },
  },
  'cable fly': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋'],
      secondaryMuscles: ['三角筋前部'],
      steps: [
        '足を前後に開いて安定させ、肘を軽く曲げてハンドルを構える。',
        '大きな弧を描くように両手を胸の前で抱え込む。',
        '胸の伸びを感じながらゆっくりと元の位置へ開く。',
      ],
      tips: [
        '肘の角度を一定に保ち、腕ではなく胸で引く意識を持つ。',
        '手を合わせた位置で1秒止めると収縮が強まる。',
      ],
    },
  },
  'dumbbell fly': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋'],
      secondaryMuscles: ['三角筋前部'],
      steps: [
        '仰向けになり、手のひらを向かい合わせて胸の上にダンベルを構える。',
        '肘を軽く曲げたまま腕を大きく開き、胸をしっかりストレッチする。',
        '胸を絞るように弧を描いてダンベルをトップへ戻す。',
      ],
      tips: [
        '肩を痛めないよう軽〜中重量で丁寧にコントロールする。',
        '大きな木を抱えるイメージで動作する。',
      ],
    },
  },
  'incline dumbbell fly': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋上部'],
      secondaryMuscles: ['三角筋前部'],
      steps: [
        'ベンチを30度にし、胸の上部の真上でダンベルを構える。',
        '肘の角度を保ったまま大きく外側へ開き、上部をストレッチする。',
        '大胸筋上部を中央に寄せる意識でトップへ戻す。',
      ],
      tips: [
        'ストレッチ時に肩がすくまないようベンチに押し付ける。',
        '下ろす局面をゆっくり行うと効きが高まる。',
      ],
    },
  },
  'pec fly': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋'],
      secondaryMuscles: ['三角筋前部'],
      steps: [
        'ハンドルが胸の中央に来るようシート高さを調整し、肘を軽く曲げる。',
        '胸の前で両ハンドルをゆっくりと合わせる。',
        '姿勢を崩さず、胸の伸びを感じる位置まで丁寧に戻す。',
      ],
      tips: [
        '閉じた位置で一瞬キープすると大胸筋にしっかり入る。',
        '腕が肩のラインより後ろに行きすぎないようにする。',
      ],
    },
  },
  'push-up': {
    en: {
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
    ja: {
      primaryMuscles: ['大胸筋'],
      secondaryMuscles: ['上腕三頭筋', '三角筋前部', '体幹'],
      steps: [
        '手を肩幅より少し広めに置き、頭からかかとまで一直線にする。',
        '脇を約45度に開き、胸が床に近づくまでコントロールして下ろす。',
        '腰が落ちないように体幹を保ちながら手のひらで床を押して戻る。',
      ],
      tips: [
        'お尻と腹筋に力を入れて腰が反らないようにする。',
        '目線は指先の少し前を見て首を自然な角度に保つ。',
      ],
    },
  },
  deadlift: {
    en: {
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
    ja: {
      primaryMuscles: ['背中', '殿筋', 'ハムストリングス'],
      secondaryMuscles: ['脊柱起立筋', '広背筋', '前腕'],
      steps: [
        '足の中央がバーの真下に来る位置に立ち、膝の外側を握って背中をまっすぐ保つ。',
        '腹圧を高めてバーの遊びを取り、脚で床を押し込むように引き上げる。',
        'トップでお尻を締めて直立し、お尻を後ろへ引くようにしてバーを下ろす。',
      ],
      tips: [
        'バーがすねと太ももに沿うように体の近くを通す。',
        'フィニッシュで腰を反らしすぎないように注意する。',
      ],
    },
  },
  'barbell row': {
    en: {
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
    ja: {
      primaryMuscles: ['広背筋', '僧帽筋'],
      secondaryMuscles: ['上腕二頭筋', '三角筋後部', '体幹'],
      steps: [
        '背中をまっすぐ保って上体を約45度前傾させ、バーを肩の下に構える。',
        '肘を後ろへ引く意識で、バーをみぞおち〜おへそ付近へ引き上げる。',
        '背中が丸まらないように腕が伸びる位置まで丁寧に下ろす。',
      ],
      tips: [
        '反動で上体を起こさず、前傾角度を一定に保つ。',
        '手先でなく肘から引く意識を持つと背中に効きやすい。',
      ],
    },
  },
  'seated cable row': {
    en: {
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
    ja: {
      primaryMuscles: ['広背筋', '僧帽筋中部'],
      secondaryMuscles: ['上腕二頭筋', '三角筋後部'],
      steps: [
        '膝を軽く曲げて座り、胸を張って背筋を伸ばしてハンドルを握る。',
        '肩甲骨を中央に寄せながら、みぞおち方向へ引き寄せる。',
        '上体が倒れすぎないようにコントロールしながら腕を戻す。',
      ],
      tips: [
        '腰を前後に揺らして反動を使わず、背中の収縮で引く。',
        '肩がすくまないように下げた状態をキープする。',
      ],
    },
  },
  'dumbbell row': {
    en: {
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
    ja: {
      primaryMuscles: ['広背筋', '僧帽筋中部'],
      secondaryMuscles: ['上腕二頭筋', '三角筋後部', '体幹'],
      steps: [
        '片手と片膝をベンチに乗せ、背中を床と平行にフラットに保つ。',
        '腰ポケットへ向かって弧を描くようにダンベルを引き上げる。',
        '広背筋が伸びるところまでコントロールして下ろす。',
      ],
      tips: [
        '真上でなくお尻の横へ引く意識で広背筋にしっかり入る。',
        '引き上げるときに体幹をひねりすぎないようにする。',
      ],
    },
  },
  'pull-up': {
    en: {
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
    ja: {
      primaryMuscles: ['広背筋'],
      secondaryMuscles: ['僧帽筋', '上腕二頭筋', '体幹'],
      steps: [
        '肩幅よりやや広めにバーを握ってぶら下がり、肩甲骨を下げる。',
        '肘を脇腹へ引き下げるようにして、あごがバーを越えるまで引き上げる。',
        '反動を使わずにゆっくりと腕が伸びる位置まで下ろす。',
      ],
      tips: [
        '腹筋を軽く締めて体が前後に揺れるのを防ぐ。',
        '最初に肩甲骨を下げる意識を持つと背中に乗りやすい。',
      ],
    },
  },
  'lat pulldown': {
    en: {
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
    ja: {
      primaryMuscles: ['広背筋'],
      secondaryMuscles: ['上腕二頭筋', '僧帽筋'],
      steps: [
        '太ももをパッドに固定し、肩幅より少し広めにバーを握る。',
        '胸を張り、肘を真下に下ろしながら鎖骨あたりへバーを引く。',
        '広背筋が伸びるところまでコントロールしてバーを戻す。',
      ],
      tips: [
        '上体を後ろへ倒しすぎず、わずかな後傾に留める。',
        '肘を背中側のポケットに入れるイメージで引く。',
      ],
    },
  },
  'face pull': {
    en: {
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
    ja: {
      primaryMuscles: ['三角筋後部', '僧帽筋'],
      secondaryMuscles: ['回旋筋腱板'],
      steps: [
        'ロープを目線の高さに設定し、親指が後ろを向くように握る。',
        '肘を高く外に開きながら、ロープをおでこ付近へ引き寄せる。',
        '肩甲骨を寄せて一瞬止め、コントロールして戻す。',
      ],
      tips: [
        '軽めの重量で肩の健康と姿勢を意識して丁寧に行う。',
        '腰を反らしたり肩をすくめたりしないようにする。',
      ],
    },
  },
  squat: {
    en: {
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
    ja: {
      primaryMuscles: ['大腿四頭筋', '殿筋'],
      secondaryMuscles: ['ハムストリングス', '体幹', '脊柱起立筋'],
      steps: [
        '足を肩幅程度に開き、つま先をやや外に向けて腹圧をしっかり高める。',
        '膝がつま先と同じ向きを保ったまま、お尻を後ろ下に下ろす。',
        '胸を張ったまま足裏全体で床を押して立ち上がる。',
      ],
      tips: [
        'かかとが浮かないように足裏全体で重心を支える。',
        '背中の自然なカーブが保てる深さまでを目安にしゃがむ。',
      ],
    },
  },
  'leg press': {
    en: {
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
    ja: {
      primaryMuscles: ['大腿四頭筋', '殿筋'],
      secondaryMuscles: ['ハムストリングス'],
      steps: [
        '足を肩幅にプレートへ置き、セーフティロックを外す。',
        '腰がシートから浮かない範囲で膝が約90度になるまでゆっくり下ろす。',
        '膝を強くロックし切らない手前まで足裏全体で押し返す。',
      ],
      tips: [
        '動作中はお尻と腰が常にパッドに密着した状態を保つ。',
        '足をやや上に置くとお尻やハムストリングスにも効きやすい。',
      ],
    },
  },
  'bulgarian split squat': {
    en: {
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
    ja: {
      primaryMuscles: ['大腿四頭筋', '殿筋'],
      secondaryMuscles: ['体幹', 'ハムストリングス'],
      steps: [
        '後ろ足の甲をベンチに乗せ、前足をしっかり前に出して安定させる。',
        '後ろ膝が床に軽く近づくまで、真下にゆっくり体を下ろす。',
        '骨盤をまっすぐ保ったまま前足で床を押して立ち上がる。',
      ],
      tips: [
        '上体をわずかに前傾させるとお尻への刺激が強まる。',
        '前膝が内側に入らないようにつま先と同じ向きに保つ。',
      ],
    },
  },
  'romanian deadlift': {
    en: {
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
    ja: {
      primaryMuscles: ['ハムストリングス', '殿筋'],
      secondaryMuscles: ['脊柱起立筋', '広背筋'],
      steps: [
        '膝を軽く曲げてバーを腰の前に持ち、胸を張って肩を後ろに引く。',
        'バーを太ももに沿わせながら、お尻を真後ろに引いて上体を倒す。',
        'ハムストリングスに強い伸びを感じたら、お尻を前に押し出して戻る。',
      ],
      tips: [
        '膝を深く曲げず、股関節の折り返し（ヒップヒンジ）で動作する。',
        '顎を上げすぎず、背骨の延長線上に頭を保つ。',
      ],
    },
  },
  'leg extension': {
    en: {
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
    ja: {
      primaryMuscles: ['大腿四頭筋'],
      secondaryMuscles: [],
      steps: [
        '膝関節がマシンの回転軸と揃うように調整し、パッドを足首の上に当てる。',
        '滑らかに膝を伸ばして太ももの前側をしっかり収縮させる。',
        'トップで一瞬止め、コントロールしながらゆっくり下ろす。',
      ],
      tips: [
        'グリップを軽く握って腰が浮かないように固定する。',
        '下ろすスピードを落とすと大腿四頭筋への刺激が高まる。',
      ],
    },
  },
  'leg curl': {
    en: {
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
    ja: {
      primaryMuscles: ['ハムストリングス'],
      secondaryMuscles: ['ふくらはぎ'],
      steps: [
        '膝をマシンの軸に合わせ、パッドをアキレス腱の少し上にセットする。',
        '腰が浮かないように、かかとをお尻へ引き寄せる。',
        '負荷を逃がさないようにゆっくり脚を伸ばし切る手前まで戻す。',
      ],
      tips: [
        '骨盤をパッドに押し付けて反動を防ごう。',
        'ウェイトが勢いよく戻らないよう最後までコントロールする。',
      ],
    },
  },
  'calf raise': {
    en: {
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
    ja: {
      primaryMuscles: ['ふくらはぎ'],
      secondaryMuscles: [],
      steps: [
        'つま先の前側をステップに乗せ、かかとを少し落とした姿勢から始める。',
        'できる限り高くつま先立ちになるように押し上げる。',
        'トップで一瞬止め、かかとをゆっくり下げてしっかりストレッチする。',
      ],
      tips: [
        '弾みをつけずゆっくり動かすことで筋肉にしっかり効く。',
        '足首が外側に倒れないようにまっすぐ押し上げる。',
      ],
    },
  },
  'overhead press': {
    en: {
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
    ja: {
      primaryMuscles: ['三角筋'],
      secondaryMuscles: ['上腕三頭筋', '大胸筋上部', '体幹'],
      steps: [
        '鎖骨の高さでバーを構え、肘を少し前に出して手首を立てる。',
        '腹筋とお尻を締め、顔の前をかすめるように真上へ押し上げる。',
        '耳の横に腕が来る位置で安定させ、コントロールして鎖骨へ戻す。',
      ],
      tips: [
        'バーが顔を通過するときだけ頭を少し引き、抜けたら頭を前に戻す。',
        '腰を反らしすぎず肋骨を締めて体幹を固める。',
      ],
    },
  },
  'dumbbell shoulder press': {
    en: {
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
    ja: {
      primaryMuscles: ['三角筋'],
      secondaryMuscles: ['上腕三頭筋', '体幹'],
      steps: [
        '背筋を伸ばして座り、耳の横にダンベルを構えて肘をわずかに前に出す。',
        '腰を反らさず、頭上に向かって滑らかに押し上げる。',
        'コントロールしながら耳の高さまでゆっくり下ろす。',
      ],
      tips: [
        '肘を真横でなくやや前に開く角度が肩関節に優しい。',
        '両足を床にしっかり踏ん張って体を安定させる。',
      ],
    },
  },
  'lateral raise': {
    en: {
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
    ja: {
      primaryMuscles: ['三角筋中部'],
      secondaryMuscles: ['僧帽筋上部'],
      steps: [
        '軽めのダンベルを体の横に持ち、肘を軽く曲げてまっすぐ立つ。',
        '肘から引き上げるように腕を横へ開き、肩の高さまで持ち上げる。',
        '負荷が抜けないようにゆっくりと元の位置へ下ろす。',
      ],
      tips: [
        '肩をすくめず、遠くへ腕を伸ばすイメージで上げる。',
        '反動を使わない重量を選ぶと三角筋中部にしっかり入る。',
      ],
    },
  },
  'rear delt fly': {
    en: {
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
    ja: {
      primaryMuscles: ['三角筋後部'],
      secondaryMuscles: ['僧帽筋'],
      steps: [
        '背中をまっすぐにして上体を前傾させ、胸の下にダンベルを下げる。',
        '肘を軽く曲げたまま、肩の後ろの力で腕を大きく横へ開く。',
        '上体を揺らさないようにコントロールして下ろす。',
      ],
      tips: [
        '軽めの重量にして三角筋後部に集中して効かせる。',
        '手首を遠くに放り出すようなイメージで広げる。',
      ],
    },
  },
  'barbell curl': {
    en: {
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
    ja: {
      primaryMuscles: ['上腕二頭筋'],
      secondaryMuscles: ['前腕'],
      steps: [
        '肩幅でバーを握ってまっすぐ立ち、肘を体の横に軽く固定する。',
        '腰を振らずに滑らかにバーを巻き上げる。',
        'トップで力こぶをしっかり収縮させ、ゆっくり下ろす。',
      ],
      tips: [
        '動作中に肘が前に逃げないように位置をキープする。',
        '終盤に反動を使わない重量で丁寧に追い込む。',
      ],
    },
  },
  'dumbbell curl': {
    en: {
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
    ja: {
      primaryMuscles: ['上腕二頭筋'],
      secondaryMuscles: ['前腕'],
      steps: [
        '肩の力を抜いてまっすぐ立ち、ダンベルを体の横に構える。',
        '手のひらを上に向けるように回しながらダンベルを巻き上げる。',
        '腕が伸びる位置までゆっくりコントロールして下ろす。',
      ],
      tips: [
        '上腕を動かさず肘から下だけ曲げる意識を持つ。',
        '片腕ずつ交互に行うとフォームが安定しやすい。',
      ],
    },
  },
  'hammer curl': {
    en: {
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
    ja: {
      primaryMuscles: ['上腕筋', '上腕二頭筋'],
      secondaryMuscles: ['前腕'],
      steps: [
        '手のひらを内側（体側）に向けたニュートラルグリップで構える。',
        '手首の向きを変えずに肩方向へまっすぐダンベルを持ち上げる。',
        '肩を揺らさずゆっくり元の位置へ下ろす。',
      ],
      tips: [
        '親指を上に向けることで前腕と腕の厚みにしっかり効く。',
        'トップで一瞬止めると負荷を逃がしにくい。',
      ],
    },
  },
  'triceps pushdown': {
    en: {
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
    ja: {
      primaryMuscles: ['上腕三頭筋'],
      secondaryMuscles: [],
      steps: [
        'ケーブルの前に立ち、肘を体の横にしっかり固定する。',
        '腕が伸び切るところまでハンドルを真下へ押し下げる。',
        '肘の位置を変えずに、前腕を90度付近までゆっくり戻す。',
      ],
      tips: [
        '肩関節を動かさず、肘の曲げ伸ばしだけで動作する。',
        '押し切った位置で一瞬止めると三頭筋が強く収縮する。',
      ],
    },
  },
  'skull crusher': {
    en: {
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
    ja: {
      primaryMuscles: ['上腕三頭筋'],
      secondaryMuscles: [],
      steps: [
        'ベンチに仰向けになり、肩の真上でバーまたはダンベルを構える。',
        '上腕の位置を保ったまま肘だけを曲げ、おでこ付近へゆっくり下ろす。',
        '肘を伸ばして元の位置へコントロールしながら押し戻す。',
      ],
      tips: [
        '肘が外に開きすぎないよう天井へ向けて安定させる。',
        '肘関節を守るため反動を使わず丁寧なテンポで行う。',
      ],
    },
  },
  plank: {
    en: {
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
    ja: {
      primaryMuscles: ['体幹'],
      secondaryMuscles: ['肩', '殿筋'],
      steps: [
        '肩の真下に肘を置き、前腕とつま先で体を支える。',
        '腹筋とお尻を締めて頭からかかとまで一直線をキープする。',
        '呼吸を止めないようにしながら姿勢を維持する。',
      ],
      tips: [
        '腰が落ちたりお尻が高く上がったりしないように注意する。',
        '長時間ダラダラやるより30〜60秒の質の高いキープが効果的。',
      ],
    },
  },
  'ab wheel rollout': {
    en: {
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
    ja: {
      primaryMuscles: ['体幹'],
      secondaryMuscles: ['広背筋', '肩'],
      steps: [
        '膝をついてホイールを握り、腕をまっすぐ伸ばしてお腹を固める。',
        '骨盤を少し後傾させたまま、ゆっくり前方へ転がす。',
        '腰が反り始める手前で腹筋の力を使って元の位置へ引き戻す。',
      ],
      tips: [
        '最初は可動域を狭くして、腰が反らない範囲から始める。',
        'スタート前に背中を軽く丸めておくと腹筋に効きやすい。',
      ],
    },
  },
  'hanging leg raise': {
    en: {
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
    ja: {
      primaryMuscles: ['腹直筋下部', '体幹'],
      secondaryMuscles: ['前腕', '腸腰筋'],
      steps: [
        'バーにぶら下がり、肩を少し引き下げて体を安定させる。',
        '骨盤を丸め上げる意識で、膝または伸ばした脚を胸の方へ引き上げる。',
        '反動で揺れないようにゆっくり脚を下ろす。',
      ],
      tips: [
        '脚を振るだけでなく骨盤を巻き上げると下腹部に効く。',
        '難しい場合は膝を曲げて丁寧に行う。',
      ],
    },
  },
  crunch: {
    en: {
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
    ja: {
      primaryMuscles: ['腹直筋'],
      secondaryMuscles: [],
      steps: [
        '仰向けで膝を立て、手は頭の後ろに軽く添える。',
        '腰を床につけたまま、みぞおちをおへそに近づけるように丸める。',
        '首を引っ張らずにゆっくり肩甲骨を下ろす。',
      ],
      tips: [
        '上体を丸めるときに息を吐き切ると収縮が強まる。',
        '大きく起き上がるより、小さく丁寧に効かせる。',
      ],
    },
  },
  running: {
    en: {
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
    ja: {
      primaryMuscles: ['心肺', '脚'],
      secondaryMuscles: ['体幹', '殿筋'],
      steps: [
        '背筋を伸ばし、肩の力を抜いて足首からわずかに前傾して走る。',
        '体の真下あたりで軽く着地し、リズムよく脚を回転させる。',
        '腕を前後にスムーズに振り、呼吸を一定のリズムに保つ。',
      ],
      tips: [
        'ジョギングは会話できるくらいの強度で有酸素ベースを作る。',
        '歩幅を広げすぎない方が膝への負担を抑えられる。',
      ],
    },
  },
  cycling: {
    en: {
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
    ja: {
      primaryMuscles: ['心肺', '大腿四頭筋'],
      secondaryMuscles: ['殿筋', 'ふくらはぎ'],
      steps: [
        'ペダルが一番下に来たとき膝が軽く曲がる高さにサドルを調整する。',
        '真下に踏み込むだけでなく、円を描くように滑らかにペダルを回す。',
        '肩の力を抜き、一定のケイデンス（回転数）をキープする。',
      ],
      tips: [
        '高回転でお尻がサドルから跳ねないようにする。',
        '負荷を段階的に上げると心肺と脚の両方を鍛えられる。',
      ],
    },
  },
  rowing: {
    en: {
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
    ja: {
      primaryMuscles: ['心肺', '背中', '脚'],
      secondaryMuscles: ['腕', '体幹'],
      steps: [
        '腕を伸ばしたまま、まず脚で力強くプレートを蹴り出す。',
        '上体をわずかに後ろへ倒しながら、ハンドルをみぞおちへ引く。',
        '戻りは「腕→上体→膝」の順で滑らかにスタート姿勢へ戻る。',
      ],
      tips: [
        '引くときは「脚→体幹→腕」の連動を意識すると効率が上がる。',
        '焦って速く漕ぐより、長く力強いストロークを心がける。',
      ],
    },
  },
  'stair climber': {
    en: {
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
    ja: {
      primaryMuscles: ['心肺', '殿筋', '大腿四頭筋'],
      secondaryMuscles: ['ふくらはぎ', '体幹'],
      steps: [
        '背筋を伸ばし、手すりは軽くバランスを取る程度に触れる。',
        '足裏全体でステップを踏み込み、かかとでしっかり押し上げる。',
        '呼吸が乱れすぎない一定のペースでリズムよく登る。',
      ],
      tips: [
        '手すりに体重をかけすぎないことで脚とお尻にしっかり効く。',
        '姿勢を高く保つと体幹も同時に鍛えられる。',
      ],
    },
  },
};

export const CATEGORY_FALLBACK_GUIDES: Record<string, BilingualExerciseGuide> = {
  chest: {
    en: {
      primaryMuscles: ['Chest'],
      secondaryMuscles: ['Front Delts', 'Triceps'],
      steps: [
        'Set your shoulder blades back and down to create a stable base.',
        'Lower under control until you feel a comfortable stretch across your chest.',
        'Press or squeeze smoothly back to the start without losing posture.',
      ],
      tips: [
        'Keep wrists stacked cleanly over your elbows.',
        'Stop short of any pinching feeling in your shoulders.',
      ],
    },
    ja: {
      primaryMuscles: ['大胸筋'],
      secondaryMuscles: ['三角筋前部', '上腕三頭筋'],
      steps: [
        '肩甲骨を寄せて下げ、安定した姿勢を作る。',
        '胸に心地よいストレッチを感じる位置までコントロールして下ろす。',
        '姿勢を崩さずに滑らかに押し戻す・絞り込む。',
      ],
      tips: [
        '手首が肘の真上に来るように安定させる。',
        '肩に違和感がある場合は可動域を浅く調整する。',
      ],
    },
  },
  back: {
    en: {
      primaryMuscles: ['Back'],
      secondaryMuscles: ['Biceps', 'Rear Delts'],
      steps: [
        'Brace your core and keep a neutral, flat spine before pulling.',
        'Drive elbows back or down to squeeze your shoulder blades together.',
        'Return slowly until your back muscles stretch smoothly.',
      ],
      tips: [
        'Lead with your elbows rather than yanking with your hands.',
        'Avoid using momentum from your lower back.',
      ],
    },
    ja: {
      primaryMuscles: ['背中'],
      secondaryMuscles: ['上腕二頭筋', '三角筋後部'],
      steps: [
        '腹圧を高め、背中をまっすぐに保ってから引き始める。',
        '肘を後ろまたは下に引き、肩甲骨をしっかり寄せる。',
        '背中の筋肉が伸びる位置までゆっくり戻す。',
      ],
      tips: [
        '手先でなく肘から引く意識を持つと背中に効きやすい。',
        '腰の反動を使わずにコントロールして行う。',
      ],
    },
  },
  legs: {
    en: {
      primaryMuscles: ['Legs', 'Glutes'],
      secondaryMuscles: ['Core'],
      steps: [
        'Brace your core and plant your feet solidly before starting each rep.',
        'Lower slowly with knees tracking smoothly in line with your toes.',
        'Drive firmly through your midfoot to return to the start.',
      ],
      tips: [
        'Keep your heels grounded and spine neutral.',
        'Control the bottom transition instead of bouncing.',
      ],
    },
    ja: {
      primaryMuscles: ['脚', '殿筋'],
      secondaryMuscles: ['体幹'],
      steps: [
        '腹圧を高め、足をしっかり安定させてから動作を始める。',
        '膝がつま先と同じ向きを保つようにゆっくり下ろす。',
        '足裏全体で床を押して力強く元の位置へ戻る。',
      ],
      tips: [
        'かかとを浮かさず、背中の自然なカーブを維持する。',
        'ボトムで弾みをつけずに丁寧に切り返す。',
      ],
    },
  },
  shoulders: {
    en: {
      primaryMuscles: ['Shoulders'],
      secondaryMuscles: ['Triceps', 'Upper Back'],
      steps: [
        'Stand or sit tall with ribs tucked and core engaged.',
        'Raise or press smoothly without shrugging toward your ears.',
        'Lower with control to keep tension on the deltoids.',
      ],
      tips: [
        'Choose manageable weight for clean, pain-free motion.',
        'Keep your neck relaxed throughout the set.',
      ],
    },
    ja: {
      primaryMuscles: ['三角筋'],
      secondaryMuscles: ['上腕三頭筋', '僧帽筋'],
      steps: [
        '背筋を伸ばし、肋骨を軽く締めて体幹を安定させる。',
        '肩をすくめずに滑らかに持ち上げる・押し上げる。',
        '負荷が抜けないようにコントロールして下ろす。',
      ],
      tips: [
        '肩に無理のない重量で綺麗な軌道を意識する。',
        '首に余計な力が入らないようにリラックスする。',
      ],
    },
  },
  arms: {
    en: {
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
    ja: {
      primaryMuscles: ['腕'],
      secondaryMuscles: ['前腕'],
      steps: [
        '上腕を体の横または頭上でしっかり固定する。',
        '肘の曲げ伸ばしだけで滑らかにコントロールする。',
        '収縮した位置で一瞬止め、ゆっくり戻す。',
      ],
      tips: [
        '体を揺らして反動を使わないようにする。',
        '高重量で崩すより、丁寧なフルレンジの方が効果的。',
      ],
    },
  },
  core: {
    en: {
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
    ja: {
      primaryMuscles: ['体幹'],
      secondaryMuscles: ['腸腰筋'],
      steps: [
        'お腹に軽く力を入れて腰が反らないように保つ。',
        '呼吸を止めず、丁寧なリズムで動作を行う。',
        'お腹の緊張を抜かないようにゆっくり戻す。',
      ],
      tips: [
        '速さより骨盤と肋骨のコントロールを重視する。',
        '腰が痛くなる場合はフォームを見直すか休憩する。',
      ],
    },
  },
  cardio: {
    en: {
      primaryMuscles: ['Cardio'],
      secondaryMuscles: ['Legs', 'Core'],
      steps: [
        'Maintain tall posture with relaxed shoulders before picking up pace.',
        'Build gradually into a sustainable rhythm and breathing pattern.',
        'Cool down with a minute or two of easier movement at the end.',
      ],
      tips: [
        'Prioritize consistency over going all-out too early.',
        'Stay hydrated between longer intervals.',
      ],
    },
    ja: {
      primaryMuscles: ['心肺'],
      secondaryMuscles: ['脚', '体幹'],
      steps: [
        '肩の力を抜いて背筋を伸ばしてからペースを上げる。',
        '呼吸が乱れすぎない持続可能なリズムを保つ。',
        '最後に1〜2分軽く流してクールダウンする。',
      ],
      tips: [
        '序盤から飛ばしすぎず、一定のペースを積み上げる。',
        '長めのセットではこまめに水分補給する。',
      ],
    },
  },
  other: {
    en: {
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
    ja: {
      primaryMuscles: ['全身'],
      secondaryMuscles: [],
      steps: [
        '安定した姿勢を作り、体幹を軽く締めてから始める。',
        '無理のない可動域で滑らかにコントロールして動かす。',
        '必要に応じてレップ間に姿勢を整え直す。',
      ],
      tips: [
        '重量を増やす前に正確なフォームを優先する。',
        '関節に鋭い痛みを感じたらすぐに中止する。',
      ],
    },
  },
};

export function getExerciseGuide(
  name: string,
  category: string,
  language: SpeechLanguage,
): ExerciseGuideContent {
  const key = name.trim().toLowerCase();
  const guide =
    EXERCISE_GUIDES[key] ??
    CATEGORY_FALLBACK_GUIDES[category.trim().toLowerCase()] ??
    CATEGORY_FALLBACK_GUIDES.other;
  return language === 'ja-JP' ? guide.ja : guide.en;
}

export function partnerCoachLine(opts: {
  partnerName: string;
  species: PetSpecies | string;
  exerciseName: string;
  language: SpeechLanguage;
}): string {
  const { partnerName, species, exerciseName, language } = opts;
  if (language === 'ja-JP') {
    switch (species) {
      case 'bear':
        return `どっしり構えて${exerciseName}だ。${partnerName}と一緒にパワー全開でいこう！`;
      case 'cat':
        return `フン、${exerciseName}ね。綺麗なフォームで見せてみなさい！${partnerName}がちゃんと見てるわ。`;
      case 'fox':
        return `${exerciseName}はコツが大事だよ。${partnerName}と賢く効かせていこう！`;
      case 'otter':
        return `${exerciseName}、いいリズムだね！${partnerName}と楽しく最後までやりきろう！`;
      case 'owl':
        return `${exerciseName}の極意を伝授しよう。焦らず正確なフォームを意識するのだ、${partnerName}の教えぞ。`;
      case 'shiba':
      default:
        return `よしっ！${exerciseName}いこう！${partnerName}が全力で応援するワン！`;
    }
  }
  switch (species) {
    case 'bear':
      return `Plant your feet and power through ${exerciseName} — ${partnerName} brings the strength!`;
    case 'cat':
      return `${exerciseName}? Show me crisp, proud form. ${partnerName} is watching closely!`;
    case 'fox':
      return `Smart technique beats brute force on ${exerciseName}. ${partnerName} has your back!`;
    case 'otter':
      return `Smooth and steady on ${exerciseName}! ${partnerName} loves the flow!`;
    case 'owl':
      return `Master the form of ${exerciseName} with patience and focus — wisdom from ${partnerName}.`;
    case 'shiba':
    default:
      return `Let's crush ${exerciseName}! ${partnerName} is cheering you on every rep!`;
  }
}

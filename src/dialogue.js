/* =====================================================================
 *  ALL GAME TEXT LIVES HERE.
 *  ---------------------------------------------------------------------
 *  Edit the strings below to change any dialogue, sign, or letter text.
 *  - Each dialogue entry is an ARRAY of messages. Each message is word-
 *    wrapped automatically into the text box (2 lines per page). Long
 *    messages are split across several pages automatically.
 *  - Use "\n" inside a message to force a line break.
 *  - LETTER_* entries are shown on the full-screen paper letter view.
 *    Each string in the array is a paragraph; the view paginates by itself.
 *  - Supported characters: A-Z a-z 0-9 space and  . , ! ? ' " - _ : ; / ( ) * & ~ é ♥ … ▼ ▶
 *    Anything else is drawn as '?'. (Use straight quotes ' and ".)
 *  - {P} is replaced with the player's name, {R} with the rival's name.
 * ===================================================================== */

const NAMES = {
  player: 'MAO',
  rival: 'JAMES',
};

const TEXT = {
  // ---------------- TITLE ----------------
  titleTop: "MAO's",
  titleMain: 'BIRTHDAY',
  titleSub: 'JOURNEY',
  titlePress: 'Press ENTER',

  // ---------------- OVERWORLD: start ----------------
  intro: [
    "School's out! Time to head home with MUDKIP.",
  ],

  // Signs (read with A when facing them)
  signStart: [
    'SEISEN INTERNATIONAL SCHOOL',
    "I didn't send this letter to the wrong address did I...?",
  ],
  signMid: [
    'BEWARE: James is known to disguise himself as Nurse Joy',
  ],
  signPond: [
    'WOOPER POND',
    '"Please do not disturb the dancers."',
  ],
  signLate: [
    'The path ahead looks... festive?',
  ],

  // ---------------- JAMES encounter ----------------
  jamesBefore: [
    "{R}: Well well well, if it isn't {P}.",
    "{R}: Running into you on your birthday... what a coincidence.",
    "{R}: Just because it's your birthday...",
    "...doesn't mean I'll go easy on you.",
    '{R}: Go PIDOVE!',
  ],

  // ---------------- BATTLE ----------------
  battleWants: '{R} wants to battle!',
  battleSendOut: '{R} sent out PIDOVE!',
  battleGo: 'Go! MUDKIP!',
  battleRunJoke: 'Really bruddah',
  battlePkmnJoke: 'MUDKIP: "Mud, mud, kip! (Soneybun, I\'m your only pokemon T_T)"',
  battleItemJoke: "The bag is full of snacks for later. Not now!",
  battleWin: "{R}: Heh...beginner's luck.",
  battleDefeated: '{P} defeated {R}!',
  battleEnemyFainted: 'Enemy PIDOVE fainted!',

  // ---------------- After battle (overworld) ----------------
  jamesAfter: [
    '{R}: You and MUDKIP make a...decent team.',
    '{R}: Oops, I dropped something. Whatever, you hold on to it.',
  ],
  jamesLeave: [
    '{R}: See you later, {P}!',
  ],
  foundLetter: '{P} found a LETTER!',
  pidoveJoin: 'PIDOVE wants to come along!',

  // ---------------- LETTER PART 1 ----------------
  LETTER_1: [
    'Happy birthday, Mao!!! :)',
    "So it looks like you've made it to chapter 17 huh. At this rate you'll be an unc like me in no time.",
    "While I haven't known you for all 17 of those wondrous years, the two years I've known you have taught me everything I need to know about how kind, uplifting, hardworking, and tenacious you are. From the way you pull all-nighters literally every other day, to the way you feel bad for pigeons because humans abandoned them, you make me feel so lucky to have met you.",
  ],

  // ---------------- WOOLOO herd ----------------
  woolooBlock: [
    'A herd of WOOLOO is blocking the path!',
    'Oh, I need to clear the path.',
    'Maybe feeding them some grass will make them go away.',
  ],
  woolooHint: [
    'Drag GRASS or REPEL onto a WOOLOO with the mouse.',
    'GRASS: a happy WOOLOO wanders away.',
    'JAMES WOOLOO only call more friends when fed.',
    'REPEL them instead!',
    "Never REPEL a normal WOOLOO!",
  ],
  woolooMore: 'More JAMES WOOLOO came!',
  woolooGameOver: 'Oh no! You scared a normal WOOLOO!',
  woolooRetry: 'Press ENTER to try again',
  woolooCleared: 'The path is clear!',
  woolooJoin: 'One WOOLOO wants to come along!',

  // ---------------- LETTER PART 2 ----------------
  LETTER_2: [
    'Speaking of all-nighters, you should try counting sheep sometime. You just might find me hiding in the herd ;)',
    "While making this game, I tried to keep track of all my favorite moments with you this year. Cafe hopping, our late-night calls, ranting about how our teachers can be such opps... there's just too much to mention.",
    'I tried to count them all, but I lost count somewhere around the Wooloo…',
  ],

  // ---------------- WOOPER pond / rhythm ----------------
  pondArrive: [
    'WOOPER are swimming in the pond...',
    'They look like they want to dance! Grab the tambourine!',
  ],
  rhythmHint: [
    'F or J: DON (red) - hit the center!',
    'D or K: KA (blue) - shake the rim!',
  ],
  rhythmResult: 'Woopers are vibing!',
  wooperJoin: 'A WOOPER wants to come along!',

  // ---------------- ENDING ----------------
  endingHold: [
    'Hold on...',
  ],
  endingJames: [
    '{R}: {P}!',
  ],
  // Each line is its own dialogue page (press A to see the next one).
  FINAL_MESSAGE: [
    'A year and a half ago, I gave a speech...',
    '...about the infinitesimally small probability...',
    '...of being where we are today.',
    'In my letter to you last year, I said...',
    '...meeting you made me the richest man in the world.',
    'But I was wrong,',
    'because being "rich" means you can count what you have.',
    "And I stopped being able to count the things you've given me...",
    '...a long, long time ago.',
    'Happy birthday, Mao :)',
  ],
  cardTitle: 'Happy Birthday!',
  cardName: '{P}',
  cardSign: 'Love, {R}',
};

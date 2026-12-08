// Hand-written fair-play mysteries. The LLM only *performs* these characters;
// it never decides who did it. Every case is solvable from what the
// suspects will say when asked the right questions.

export interface Suspect {
  id: string;
  name: string;
  /** Words a caller might say to ask for this person. Lower-case. */
  aliases: string[];
  /** Keypad digit that patches the caller through. */
  digit: string;
  /** TTS voice (Google Chirp3-HD voice name by default). */
  voice: string;
  role: string;
  /** How they talk: accent-free style notes for the model. */
  style: string;
  /** What they tell police when first asked where they were. */
  alibi: string;
  /** What actually happened, from their side. Never stated outright unless cracked. */
  truth: string;
  /** Embarrassing but innocent thing they hide (red herring). Culprit has none. */
  secret?: string;
  /** Facts they will share if the caller asks about the topic. */
  knows: string[];
  /** Only for the culprit: the confrontation that breaks them. */
  crackWhen?: string;
  crackLine?: string;
}

export interface Clue {
  id: string;
  /** What the caller needs to point out. */
  description: string;
  /** Keyword groups; a reason matches if every group has at least one hit. */
  keywords: string[][];
}

export interface Case {
  id: string;
  title: string;
  /** Sergeant's opening briefing, spoken. Keep under ~35 seconds. */
  briefing: string;
  suspects: Suspect[];
  culprit: string;
  clues: Clue[];
  /** Spoken after a correct solve. */
  solution: string;
}

export const CASES: Case[] = [
  {
    id: "violin",
    title: "The Vanishing Violin",
    briefing:
      "Tonight's case. At the Harbor Hotel jazz lounge, a hundred-year-old violin vanished from the green room between nine and nine-thirty. " +
      "Three people were around. Ruth Calloway, the singer. Leo Marsh, the bartender. And Felix Arden, the stage manager. " +
      "Press one for Ruth, two for Leo, three for Felix, or just say a name. Press zero to come back to me. " +
      "When you know who did it, tell me who, and what gave them away.",
    culprit: "felix",
    suspects: [
      {
        id: "ruth",
        name: "Ruth Calloway",
        aliases: ["ruth", "calloway", "singer", "the singer"],
        digit: "1",
        voice: "en-US-Chirp3-HD-Aoede",
        role: "Jazz singer, headlining the lounge this week",
        style: "Warm, smoky, theatrical, calls the caller 'sugar' or 'darling', a little vain.",
        alibi: "I was on stage from nine to nine forty-five. Two hundred people saw me.",
        truth:
          "She sang from nine to nine forty-five, except a five minute break around nine fifteen while the band played an instrumental. " +
          "On that break she slipped out the side door to smoke, which her contract forbids. " +
          "Also on that break she went to the lobby to call her sister on the house phone, but every lobby phone was dead because the storm knocked the lines out at nine o'clock. The desk clerk told her the lines were down all night.",
        secret: "She smoked outside on her break, which breaks her contract. She first denies taking any break at all.",
        knows: [
          "The lobby phones were completely dead from nine o'clock on because of the storm; the desk clerk said so. She only admits this once she admits she took a break.",
          "She saw Felix in the hallway near the green room around nine ten, carrying nothing.",
          "The violin belongs to Mrs. Vale, the hotel owner, and is insured for a fortune.",
        ],
      },
      {
        id: "leo",
        name: "Leo Marsh",
        aliases: ["leo", "marsh", "bartender", "the bartender"],
        digit: "2",
        voice: "en-US-Chirp3-HD-Charon",
        role: "Night bartender",
        style: "Laid-back, wisecracking, nervous laugh when pressed, says 'look' a lot.",
        alibi: "I never left the bar. Not once all night.",
        truth:
          "He left the bar from about nine ten to nine twenty-five to meet a man in the back alley about a gambling debt he owes. " +
          "From the alley at about nine twenty he saw someone in a dark grey hotel staff coat carry a long black case out of the service door and put it in the trunk of a silver sedan.",
        secret: "He owes money to a bookie and met him in the alley. He first insists he never left the bar.",
        knows: [
          "Only stage crew and managers wear the dark grey staff coats; bar staff wear white jackets.",
          "Felix Arden drives a silver sedan; Leo has seen it in the staff lot every night.",
          "He did not see the face of the person with the case, only the grey coat and the long black case.",
        ],
      },
      {
        id: "felix",
        name: "Felix Arden",
        aliases: ["felix", "arden", "stage manager", "manager"],
        digit: "3",
        voice: "en-US-Chirp3-HD-Fenrir",
        role: "Stage manager of the lounge",
        style: "Polite, precise, slightly too helpful, over-explains, uses formal words.",
        alibi:
          "From nine ten to nine thirty I was in the lobby on the house phone with the insurance company about the storm damage.",
        truth:
          "He took the violin from the green room at about nine fifteen, carried it out the service door in its long black case at nine twenty wearing his grey staff coat, and locked it in the trunk of his silver sedan. " +
          "He plans to sell it to a collector to pay off debts. The phone story is a lie: the lobby phones were dead all night.",
        knows: [
          "He knows the violin case is long and black because he packs it every night, but he never mentions he saw it tonight.",
          "He will say Leo the bartender is suspicious because Leo 'disappears from the bar sometimes'.",
        ],
        crackWhen:
          "the caller points out that the lobby phones were dead from nine o'clock because of the storm, so he cannot have been on the house phone, OR the caller says someone in a grey staff coat was seen putting a long black case into a silver sedan",
        crackLine:
          "All right. All right! The phones were dead. I took it. Mrs. Vale was going to fire me anyway, and the collector offered more money than I'll make in ten years. It's in my trunk.",
      },
    ],
    clues: [
      {
        id: "phones",
        description: "The lobby phones were dead from nine because of the storm, so Felix's phone alibi is a lie.",
        keywords: [["phone", "phones", "line", "lines", "call"], ["dead", "down", "out", "storm", "working", "broken", "lie", "lied"]],
      },
      {
        id: "coat",
        description: "A person in a grey staff coat carried a long black case to a silver sedan, and Felix wears that coat and drives that car.",
        keywords: [["coat", "grey", "gray", "staff", "sedan", "car", "trunk", "silver"]],
      },
    ],
    solution:
      "Felix said he was on the lobby phone, but the storm killed those lines at nine. Leo saw a grey staff coat carry the long black case to a silver sedan, and that's Felix's coat and Felix's car. The violin was in his trunk.",
  },
  {
    id: "pie",
    title: "The Blue Ribbon Swap",
    briefing:
      "Tonight's case. At the Cedar County Fair, Grandma Lou's famous apple pie, the favourite to win, tasted like the ocean. Someone swapped her sugar for salt before judging at two o'clock. " +
      "Three people had a chance. Hank Bodie, her rival baker. June Pell, one of the judges. And Marco Reyes, a teenage volunteer. " +
      "Press one for Hank, two for June, three for Marco, or say a name. Zero brings you back to me. " +
      "When you've got it, tell me who did it, and how you know.",
    culprit: "june",
    suspects: [
      {
        id: "hank",
        name: "Hank Bodie",
        aliases: ["hank", "bodie", "baker", "rival"],
        digit: "1",
        voice: "en-US-Chirp3-HD-Orus",
        role: "Rival baker, won second place three years running",
        style: "Gruff, proud, defensive, folksy sayings, hates losing.",
        alibi: "I was at my own table all morning, babysitting my cherry pie. Didn't go near Lou's stuff.",
        truth:
          "He stayed at his table all morning, but he is ashamed because his pie crust this year is store-bought, not homemade. " +
          "At about twelve fifteen he went to the parking lot to grab more napkins and saw June Pell's red pickup truck, the one with the 'I brake for pie' bumper sticker, already parked there.",
        secret: "His crust is store-bought this year. He gets very touchy if asked about his crust.",
        knows: [
          "He saw June Pell's red pickup truck in the fair lot at about twelve fifteen.",
          "Grandma Lou keeps her sugar in an old blue tin jar with a cartoon bee on it.",
          "He thinks June Pell had money riding on the contest; he heard rumours of a bet at the diner.",
        ],
      },
      {
        id: "june",
        name: "June Pell",
        aliases: ["june", "pell", "judge", "the judge"],
        digit: "2",
        voice: "en-US-Chirp3-HD-Leda",
        role: "Contest judge",
        style: "Brisk, sweet on the surface, a little condescending, calls the caller 'hon'.",
        alibi: "My flight landed at one fifteen and I drove straight here. I walked into the fair at one forty-five, just in time to judge.",
        truth:
          "She arrived at the fair at about twelve ten, badged in at the volunteer gate, and swapped the sugar in Grandma Lou's blue bee jar for salt while the baking tent was quiet. " +
          "She bet five hundred dollars with a friend that Hank would finally win. There was no flight.",
        knows: [
          "She will mention Marco the volunteer was 'running around near the pies all morning'.",
          "She knows the sugar was in a blue jar with a bee on it, which she should not know if she only arrived at one forty-five.",
        ],
        crackWhen:
          "the caller points out the gate scanner logged her badge at about twelve ten, OR that her red pickup truck was seen in the lot at twelve fifteen, OR that she knew about the blue bee jar although she claims she arrived at one forty-five",
        crackLine:
          "Oh, for heaven's sake. Fine. I came early. I put the salt in the bee jar. Five hundred dollars, hon. Do you know what a judge gets paid? A ribbon.",
      },
      {
        id: "marco",
        name: "Marco Reyes",
        aliases: ["marco", "reyes", "volunteer", "teen", "kid"],
        digit: "3",
        voice: "en-US-Chirp3-HD-Puck",
        role: "Sixteen-year-old volunteer who runs the badge scanner at the volunteer gate",
        style: "Talks fast, nervous, honest, says 'like' and 'honestly' a lot, eager to help.",
        alibi: "I was at the volunteer gate scanning badges all day. You can check the scanner.",
        truth:
          "He scanned badges at the volunteer gate all day. At around eleven he snuck a slice of a pie from the cooling rack, which he's terrified to admit. " +
          "The scanner log shows judge June Pell's badge scanned in at twelve ten. He remembers because she was the first judge in, and she was carrying a small paper bag.",
        secret: "He ate a slice of someone's pie at eleven. He blurts it out if pressed about the pies, then begs you not to tell.",
        knows: [
          "The scanner log says June Pell's judge badge came through the volunteer gate at twelve ten.",
          "June was carrying a small white paper bag when she came in.",
          "The baking tent was empty between noon and twelve thirty because everyone went to the tractor pull.",
        ],
      },
    ],
    clues: [
      {
        id: "scanner",
        description: "The gate scanner logged June's badge at twelve ten, long before her claimed one forty-five arrival.",
        keywords: [["scanner", "badge", "gate", "log", "scanned", "twelve", "12"]],
      },
      {
        id: "truck",
        description: "Hank saw June's red pickup in the lot at twelve fifteen.",
        keywords: [["truck", "pickup", "parking", "lot", "car", "sticker"]],
      },
      {
        id: "jar",
        description: "June knew the sugar was in the blue bee jar, which she couldn't know if she arrived at one forty-five.",
        keywords: [["jar", "bee", "blue"]],
      },
      {
        id: "flight",
        description: "June's flight story is false; she was at the fair before noon-thirty.",
        keywords: [["flight", "plane", "airport", "landed"], ["lie", "lied", "early", "before", "already", "twelve", "12", "noon"]],
      },
    ],
    solution:
      "June said she flew in and arrived at one forty-five, but Marco's scanner logged her badge at twelve ten, and Hank saw her red pickup in the lot. She even knew about Lou's blue bee jar. She had five hundred dollars bet on Hank.",
  },
  {
    id: "radio",
    title: "Static on Channel Nine",
    briefing:
      "Tonight's case. At radio station KNYT, the five thousand dollar contest prize vanished from the studio safe during the late show. The safe was opened at about five past one in the morning. " +
      "Three people were in the building. Nina Frost, the overnight DJ. Owen Pike, the night janitor. And Carl Dunn, the producer. " +
      "Press one for Nina, two for Owen, three for Carl, or just say a name. Zero brings you back to me. " +
      "Tell me who did it and what gave them away.",
    culprit: "carl",
    suspects: [
      {
        id: "nina",
        name: "Nina Frost",
        aliases: ["nina", "frost", "dj", "the dj", "deejay"],
        digit: "1",
        voice: "en-US-Chirp3-HD-Kore",
        role: "Overnight radio DJ",
        style: "Velvet radio voice, cool, dry humour, talks like she's on air.",
        alibi: "I was live on the air from midnight to four. Listen back to the tape.",
        truth:
          "The one o'clock segment was pre-recorded. She slipped out from twelve fifty-five to one twenty to get tacos from the truck across the street, which breaks station rules. " +
          "She knows that last month, when the station manager was off sick, Carl Dunn was the one who reset the safe combination, she watched him do it.",
        secret: "Her one o'clock segment was pre-recorded and she went out for tacos. She first insists she was live the whole time.",
        knows: [
          "Last month Carl reset the safe combination himself while the manager was sick.",
          "When she left at twelve fifty-five, Carl was alone in the control room next to the safe.",
          "Owen the janitor was mopping upstairs when she left.",
        ],
      },
      {
        id: "owen",
        name: "Owen Pike",
        aliases: ["owen", "pike", "janitor", "the janitor", "cleaner"],
        digit: "2",
        voice: "en-US-Chirp3-HD-Charon",
        role: "Night janitor, twenty years at the station",
        style: "Slow, kind, old-timer, long pauses, notices little things, a bit hard of hearing.",
        alibi: "I was cleaning the second floor all night.",
        truth:
          "He was cleaning upstairs. At about one oh five he came down for a fresh mop bucket and through the control room window heard the safe's beep, beep, beep, long beep opening tone. " +
          "The only person in the control room was Carl, with his back to the window. Owen did not want to get involved.",
        secret: "He secretly naps in the supply closet for half an hour most nights, from about two to two thirty. He admits it sheepishly.",
        knows: [
          "At one oh five he heard the safe's opening beeps from the control room, and only Carl was in there.",
          "Nina was not in the building at that time, her booth was dark and the tape machine was running.",
          "Carl left at one thirty, much earlier than usual, carrying his gym bag.",
        ],
      },
      {
        id: "carl",
        name: "Carl Dunn",
        aliases: ["carl", "dunn", "producer", "the producer"],
        digit: "3",
        voice: "en-US-Chirp3-HD-Puck",
        role: "Late show producer",
        style: "Fast-talking, charming, salesman energy, deflects with jokes.",
        alibi:
          "I couldn't open that safe if I tried. Only the station manager knows the combination. I was in the control room running the board.",
        truth:
          "He reset the safe combination himself last month, so he knows it. At one oh five, while Nina's pre-recorded segment played and she was out, he opened the safe and put the five thousand dollars in his gym bag, then left early at one thirty.",
        knows: [
          "He will point out that Nina 'disappears during the one o'clock hour' to make her look guilty.",
          "He will say Owen 'wanders everywhere with his keys'.",
        ],
        crackWhen:
          "the caller says Carl himself reset the safe combination last month, OR that Owen heard the safe beeps at one oh five when only Carl was in the control room",
        crackLine:
          "Okay, okay, cut the mic. Yeah, I reset the combo. I needed that money, the loan sharks don't take IOUs. It's in my gym bag. Happy?",
      },
    ],
    clues: [
      {
        id: "combo",
        description: "Carl claims he doesn't know the combination, but he reset it himself last month.",
        keywords: [["combination", "combo", "code", "reset", "changed"]],
      },
      {
        id: "beeps",
        description: "Owen heard the safe open at one oh five when only Carl was in the control room.",
        keywords: [["beep", "beeps", "heard", "sound", "tone", "owen", "janitor", "alone", "control room"]],
      },
    ],
    solution:
      "Carl said only the manager knew the combination, but Nina watched Carl reset it himself last month. And Owen heard the safe beep open at one oh five when Carl was alone in the control room. The money left in his gym bag.",
  },
];

/** Case of the day: rotates at midnight UTC. */
export function caseForDate(d: Date, cases: Case[] = CASES): Case {
  const day = Math.floor(d.getTime() / 86_400_000);
  return cases[((day % cases.length) + cases.length) % cases.length]!;
}

export function caseById(id: string): Case | undefined {
  return CASES.find((c) => c.id === id);
}

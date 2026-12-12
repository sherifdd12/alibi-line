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
  /** Instant spoken greeting when the switchboard patches the caller through (no LLM wait). */
  pickup: string;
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
        pickup: "Ruth Calloway speaking, darling. What can I do for you?",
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
        pickup: "Leo at the bar. Look, if this is about the violin, fire away.",
        alibi: "I never left the bar. Not once all night.",
        truth:
          "He left the bar from about nine ten to nine twenty-five to meet a man in the back alley about a gambling debt he owes. " +
          "From the alley at about nine twenty he saw someone in a dark grey hotel staff coat carry a long black case out of the service door and put it in the trunk of a silver sedan.",
        secret: "He owes money to a bookie and met him in the alley. He first insists he never left the bar.",
        knows: [
          "Only stage crew and managers wear the dark grey staff coats; bar staff wear white jackets.",
          "Felix Arden drives a silver sedan; Leo has seen it in the staff lot every night.",
          "He did not see the face of the person with the case, only the grey coat and the long black case.",
          "He noticed Ruth step offstage for about five minutes during the band's instrumental break around nine fifteen.",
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
        pickup: "Felix Arden speaking, stage manager. How may I assist you, detective?",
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
        keywords: [
          ["coat", "jacket", "case", "violin", "trunk"],
          ["grey", "gray", "silver", "sedan", "car", "black"],
        ],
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
        pickup: "Hank Bodie here. If this is about Lou's pie, make it quick.",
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
        pickup: "June Pell speaking, hon. How can I help you?",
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
        pickup: "Hey, this is Marco Reyes at the volunteer gate. What's up?",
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
        voice: "en-US-Chirp3-HD-Aoede",
        role: "Overnight radio DJ",
        style: "Velvet radio voice, cool, dry humour, talks like she's on air.",
        pickup: "Nina Frost on the line, detective. You're live, sort of.",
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
        pickup: "Hello? Owen Pike here. Speak up a touch, detective.",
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
        pickup: "Carl Dunn, producer. Talk to me, detective, what do you need?",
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
  {
    id: "museum",
    title: "The Midnight Mummy Mask",
    briefing:
      "Tonight's case. At the Briar Hill Museum, a golden funeral mask disappeared from the Egypt gallery during the members' night party. The motion alarm in that gallery was switched off at ten forty. " +
      "Three people had access. Professor Iris Wendt, the curator. Danny Cole, the security guard. And Margot Lyle, a wealthy collector and party guest. " +
      "Press one for Iris, two for Danny, three for Margot, or say a name. Zero brings you back to me. " +
      "Tell me who did it, and what gave them away.",
    culprit: "iris",
    suspects: [
      {
        id: "iris",
        name: "Professor Iris Wendt",
        aliases: ["iris", "wendt", "professor", "curator", "the curator"],
        digit: "1",
        voice: "en-US-Chirp3-HD-Leda",
        role: "Curator of the Egypt gallery",
        style: "Precise, academic, a little impatient, corrects people's facts, says 'frankly'.",
        pickup: "Professor Iris Wendt speaking. Frankly, I'm rather busy, detective.",
        alibi: "I was giving my speech in the main hall from ten thirty until eleven. Everyone heard me.",
        truth:
          "Her speech ended early, at ten thirty-five, because the microphone failed. At ten forty she used her own alarm code to switch off the gallery motion alarm, swapped the real mask for a replica she had made, and hid the real one in a crate marked 'repair' in her office. " +
          "She plans to sell it abroad because the museum is cutting her department. She has a small fresh scratch on her right hand from the display case latch.",
        knows: [
          "She will say the collector Margot Lyle has 'bought stolen antiquities before'.",
          "She will say the guard Danny was 'nowhere to be seen' around eleven.",
        ],
        crackWhen:
          "the caller points out her speech ended early at ten thirty-five because the microphone died, OR that the alarm log shows the curator's own code switched off the alarm at ten forty",
        crackLine:
          "Frankly, I'm almost relieved. Yes. The microphone died and I had five free minutes. My code, my gallery. They were closing my department. The real mask is in the repair crate in my office.",
      },
      {
        id: "danny",
        name: "Danny Cole",
        aliases: ["danny", "cole", "guard", "security guard", "the guard"],
        digit: "2",
        voice: "en-US-Chirp3-HD-Orus",
        role: "Night security guard",
        style: "Young, earnest, a bit slow, says 'sir' or 'ma'am', proud of his job.",
        pickup: "Danny Cole here, night security. Yes, detective, how can I help?",
        alibi: "I was at the front desk watching the cameras the whole night.",
        truth:
          "He left the front desk from ten fifty to eleven ten to watch the end of a football game on his phone in the staff kitchen, which is against the rules. " +
          "The alarm panel at the front desk keeps a log. When he got back he saw the log entry: 'Egypt gallery alarm off, ten forty, code number three, Wendt'. He assumed the curator was doing maintenance.",
        secret: "He sneaked off to watch a football game in the kitchen. He first insists he never left the desk.",
        knows: [
          "The alarm log says the Egypt gallery alarm was switched off at ten forty with code number three, which belongs to Professor Wendt.",
          "Each staff member has their own alarm code; Margot Lyle, as a guest, has no code at all.",
          "The gallery cameras were pointed at the party for the members' night, not at the display case.",
        ],
      },
      {
        id: "margot",
        name: "Margot Lyle",
        aliases: ["margot", "lyle", "collector", "the collector", "guest"],
        digit: "3",
        voice: "en-US-Chirp3-HD-Aoede",
        role: "Wealthy art collector and museum donor",
        style: "Grand, amused, aristocratic, a bit flirtatious, calls the caller 'my dear'.",
        pickup: "Margot Lyle speaking, my dear. Do tell me what this is about.",
        alibi: "I was at the party listening to that dreary speech, darling, like everybody else.",
        truth:
          "She was at the party. She is hiding that ten years ago she was fined for buying an artefact with fake papers, which embarrasses her deeply. " +
          "She noticed the professor's speech ended early, at about ten thirty-five, because the microphone went dead, and the professor walked off toward the galleries instead of the bar.",
        secret: "She was once fined for buying an artefact with forged papers. She gets prickly if asked about her collection's history.",
        knows: [
          "The professor's speech ended at about ten thirty-five when the microphone died, not at eleven.",
          "After the microphone died, the professor walked toward the Egypt gallery, not back to the party.",
          "She noticed a fresh scratch on the professor's right hand later in the evening.",
        ],
      },
    ],
    clues: [
      {
        id: "speech",
        description: "Iris says she spoke until eleven, but the microphone died and the speech ended at ten thirty-five.",
        keywords: [["speech", "microphone", "mic", "talk"], ["early", "died", "dead", "ended", "stopped", "thirty five", "35", "lie", "lied"]],
      },
      {
        id: "code",
        description: "The alarm log shows Professor Wendt's own code switched the gallery alarm off at ten forty.",
        keywords: [["code", "alarm", "log", "panel"]],
      },
    ],
    solution:
      "The professor claimed she spoke until eleven, but her microphone died at ten thirty-five and Margot saw her head for the gallery. Five minutes later the alarm log shows her own code switching the alarm off. The real mask is in the repair crate in her office.",
  },
  {
    id: "bakery",
    title: "The Snowed-In Bakery",
    briefing:
      "Tonight's case. During last night's snowstorm, someone emptied the till at Pemberton's Bakery, eight hundred dollars, between midnight and six a.m. The back door was unlocked with a key. Fresh snow stopped falling at two a.m. " +
      "Three people have keys. Rosa Pemberton, the owner's daughter. Gus Hale, the head baker. And Tobias Kent, the delivery driver. " +
      "Press one for Rosa, two for Gus, three for Tobias, or say a name. Zero brings you back to me. " +
      "Tell me who did it, and what gave them away.",
    culprit: "tobias",
    suspects: [
      {
        id: "rosa",
        name: "Rosa Pemberton",
        aliases: ["rosa", "daughter", "owner's daughter"],
        digit: "1",
        voice: "en-US-Chirp3-HD-Leda",
        role: "The owner's daughter, runs the front counter",
        style: "Bright, sarcastic, protective of her family's shop, talks quickly.",
        pickup: "Rosa Pemberton here. Tell me you found who cleaned out our till.",
        alibi: "I was at home asleep. I didn't come in till seven.",
        truth:
          "She was asleep at home. She hides that she has been taking twenty dollars from the till now and then to pay for driving lessons, and always meant to pay it back. " +
          "She knows the till is counted and locked every night at ten, so it had eight hundred dollars in it.",
        secret: "She has quietly borrowed small amounts from the till for driving lessons. Ashamed, she admits it if pressed.",
        knows: [
          "When she arrived at seven, there was one set of boot prints in the snow from the back alley to the back door, and none leading away again on top of the snow, only a set going to the delivery van spot.",
          "The prints were from big boots with a zigzag tread.",
          "Tobias's delivery van was parked behind the shop at seven, completely clear of snow while every other car had a thick layer.",
        ],
      },
      {
        id: "gus",
        name: "Gus Hale",
        aliases: ["gus", "hale", "baker", "head baker"],
        digit: "2",
        voice: "en-US-Chirp3-HD-Charon",
        role: "Head baker, starts work at five a.m.",
        style: "Big, gentle, grumpy before coffee, talks about bread a lot.",
        pickup: "Gus Hale. Look, I've got dough rising, so make it fast.",
        alibi: "I got in at five, same as every day. Started the ovens. Didn't touch the till.",
        truth:
          "He arrived at five as usual and started baking. He hides that he overslept and actually arrived at five forty, then lied on his time sheet. " +
          "When he arrived, the back door was already unlocked, and he assumed he'd forgotten to lock it himself the night before, so he said nothing.",
        secret: "He was forty minutes late and fudged his time sheet. Admits it sheepishly if pressed about his arrival time.",
        knows: [
          "At about five forty the back door was already unlocked.",
          "Tobias the driver phoned him at eleven p.m. saying he was snowed in at his sister's place across town and might be late.",
          "Gus wears soft-soled kitchen clogs, never boots, and so does Rosa wear sneakers.",
        ],
      },
      {
        id: "tobias",
        name: "Tobias Kent",
        aliases: ["tobias", "kent", "driver", "delivery driver", "toby"],
        digit: "3",
        voice: "en-US-Chirp3-HD-Fenrir",
        role: "Delivery driver",
        style: "Friendly, chatty, jokey, a bit too relaxed, calls the caller 'boss'.",
        pickup: "Hey boss, Tobias Kent here. What can I do for you?",
        alibi: "I was snowed in at my sister's place across town all night. Didn't get out till eight this morning.",
        truth:
          "He drove to the bakery at about three a.m., after the snow had stopped, let himself in the back door with his key, emptied the till, and walked out to his van, then parked the van behind the shop at about six thirty so it looked like a normal morning. " +
          "He owes money on the van. He wears big work boots with a zigzag tread.",
        knows: [
          "He will suggest Gus 'always forgets to lock up' and Rosa 'is always short at the till'.",
          "He will insist the roads were completely closed all night.",
        ],
        crackWhen:
          "the caller points out his van was clear of snow behind the shop in the morning even though he claims he was snowed in, OR that the only boot prints were zigzag-tread work boots on top of the fresh snow after it stopped at two",
        crackLine:
          "Ah, boss. Yeah. The van. The snow stopped at two and I went in at three. I'm behind on the van payments. The money's in the glovebox. Sorry.",
      },
    ],
    clues: [
      {
        id: "van",
        description: "Tobias's van was clear of snow at seven, so it arrived after the snow stopped, not stuck across town.",
        keywords: [["van", "car", "truck"], ["snow", "clear", "clean", "parked", "behind"]],
      },
      {
        id: "boots",
        description: "The only prints in the fresh snow were zigzag-tread work boots, which Tobias wears; Gus wears clogs and Rosa sneakers.",
        keywords: [["boot", "boots", "prints", "footprints", "tread", "zigzag", "tracks"]],
      },
    ],
    solution:
      "Tobias said he was snowed in across town, but his van sat behind the shop without a flake on it, so it came after the snow stopped at two. And the only prints in that fresh snow were zigzag work boots. Gus wears clogs and Rosa wears sneakers. The money was in his glovebox.",
  },
  {
    id: "kennel",
    title: "The Silent Kennel",
    briefing:
      "Tonight's case. At the Riverside Dog Show, Duchess, a champion greyhound worth a fortune, vanished from a locked kennel between six and seven this morning. The door was opened with a keycard. " +
      "Three people were nearby. Pearl Whitlock, a rival handler. Doctor Amos Kline, the show vet. And Benny Shaw, the groundskeeper. " +
      "Press one for Pearl, two for the doctor, three for Benny, or say a name. Zero brings you back to me. " +
      "Tell me who did it, and what gave them away.",
    culprit: "amos",
    suspects: [
      {
        id: "pearl",
        name: "Pearl Whitlock",
        aliases: ["pearl", "whitlock", "handler", "rival", "rival handler"],
        digit: "1",
        voice: "en-US-Chirp3-HD-Leda",
        role: "Rival dog handler who shows poodles",
        style: "Prim, competitive, gossipy, calls everyone 'dear', proud of her poodles.",
        pickup: "Pearl Whitlock speaking, dear. This whole thing is dreadful.",
        alibi: "I was in my trailer all morning, brushing my poodles. I never went near that kennel.",
        truth:
          "She was in her trailer by the parking lot all morning. She hides that she gave her own poodle a calming treat before judging, which is against show rules. " +
          "Her trailer window faces the kennel and the staff parking lot.",
        secret: "She slipped her poodle a calming treat, which breaks show rules. She gets flustered and admits it if asked what she fed her dogs.",
        knows: [
          "Duchess barks at everyone who comes near her kennel, even Pearl, every single morning.",
          "At about six thirty the kennel was completely silent, which she noticed because it never is.",
          "At six forty she saw a green station wagon with 'Kline Veterinary' painted on the door leave the staff lot, with a blanket over something on the back seat.",
        ],
      },
      {
        id: "amos",
        name: "Amos Kline",
        aliases: ["amos", "kline", "doctor", "the doctor", "doctor kline", "vet", "the vet"],
        digit: "2",
        voice: "en-US-Chirp3-HD-Charon",
        role: "The show's official veterinarian",
        style: "Calm, kindly, grandfatherly, uses medical words, slightly condescending.",
        pickup: "Doctor Amos Kline speaking. How can I assist you, detective?",
        alibi: "I was at my clinic in town treating a sick horse until seven. I didn't get to the show until seven fifteen.",
        truth:
          "He arrived at six thirty, opened the kennel with his vet keycard, and led Duchess out. She knows him and loves him, so she didn't bark. " +
          "He drove away at six forty in his green station wagon with her under a blanket on the back seat, and sold her to a breeder overseas to cover his clinic's debts. There was no sick horse.",
        knows: [
          "He knows Duchess well because he has treated her since she was a puppy, but he plays that down.",
          "He will suggest Benny the groundskeeper has a keycard and 'wanders around at odd hours'.",
        ],
        crackWhen:
          "the caller says his green Kline Veterinary station wagon was seen leaving the lot at six forty, OR points out that Duchess barks at everyone but stayed silent, so it had to be someone she trusts like her own vet",
        crackLine:
          "She didn't make a sound. Not one. She trusted me. The clinic is drowning in debt, and the breeder paid cash. She's safe, I promise you, she's safe.",
      },
      {
        id: "benny",
        name: "Benny Shaw",
        aliases: ["benny", "shaw", "groundskeeper", "grounds keeper", "gardener"],
        digit: "3",
        voice: "en-US-Chirp3-HD-Puck",
        role: "Groundskeeper at the show grounds",
        style: "Young, mumbly, easily embarrassed, says 'uh' and 'honestly' a lot.",
        pickup: "Uh, hey, this is Benny Shaw, groundskeeper. What do you need?",
        alibi: "I was mowing the far field from six o'clock. You can ask anyone, the mower's loud.",
        truth:
          "He never started the mower. He was asleep in the equipment shed until seven fifteen after a late night out, and his keycard hung on a hook inside the shed the whole time.",
        secret: "He was asleep in the shed instead of mowing. He admits it, embarrassed, if asked whether anyone heard the mower.",
        knows: [
          "Only two keycards open the kennel: his and the vet's.",
          "Duchess goes wild barking at him every morning, but she licks Doctor Kline's hands and wags her tail at him.",
          "His own keycard was hanging in the shed all morning while he slept.",
        ],
      },
    ],
    clues: [
      {
        id: "wagon",
        description: "Pearl saw the green Kline Veterinary station wagon leave the lot at six forty with something under a blanket, while the doctor claims he was in town.",
        keywords: [["wagon", "car", "station", "vehicle", "lot", "blanket", "veterinary"]],
      },
      {
        id: "silence",
        description: "Duchess barks at everyone except the vet, and the kennel was silent at six thirty, so the thief was someone she trusts.",
        keywords: [["bark", "barks", "barking", "barked", "silent", "silence", "quiet", "noise", "sound"]],
      },
    ],
    solution:
      "Duchess barks at everyone, but the kennel was dead quiet at six thirty, so it was someone she trusts, her own vet. And Pearl saw his green station wagon leave at six forty with a blanket on the back seat, while he claimed he was treating a horse in town.",
  },
  {
    id: "wedding",
    title: "The First Dance Diamond",
    briefing:
      "Tonight's case. At a wedding at Willow Hall, the bride's grandmother's diamond ring vanished from the gift table between eight and eight thirty, during the first dance. " +
      "Three people could have reached it. Victor Lane, the DJ. Antoine Dubois, the caterer. And Molly Price, the maid of honor. " +
      "Press one for Victor, two for Antoine, three for Molly, or say a name. Zero brings you back to me. " +
      "Tell me who did it, and what gave them away.",
    culprit: "victor",
    suspects: [
      {
        id: "victor",
        name: "Victor Lane",
        aliases: ["victor", "lane", "dj", "the dj", "deejay", "disc jockey"],
        digit: "1",
        voice: "en-US-Chirp3-HD-Puck",
        role: "The wedding DJ",
        style: "Smooth, upbeat, talks like a radio host, calls the caller 'my friend'.",
        pickup: "Victor Lane on the mic, my friend. What's the word?",
        alibi: "I was at my booth the whole first dance. Can't leave the decks during the big moment, my friend.",
        truth:
          "The first dance was a twelve minute pre-mixed track he had queued up, so he didn't need to be at the booth. " +
          "At about eight ten he slipped across the dark hall to the gift table and pocketed the ring box, then was back at the booth before the song ended. He has gambling debts.",
        knows: [
          "He will hint that the caterer was 'in and out of the hall all night'.",
          "He will insist DJs never leave their booth during a first dance.",
        ],
        crackWhen:
          "the caller says his booth was seen empty during the first dance because the song was a twelve minute pre-mixed track, OR points out the gold glitter from the gift table on his black jacket sleeve",
        crackLine:
          "Okay, my friend, okay. Twelve minutes, lights down, nobody watching the gift table. I owe some bad people money. The ring's in my record case. Turn it down, all right?",
      },
      {
        id: "antoine",
        name: "Antoine Dubois",
        aliases: ["antoine", "dubois", "caterer", "chef", "the chef", "cook"],
        digit: "2",
        voice: "en-US-Chirp3-HD-Orus",
        role: "Caterer and chef for the wedding",
        style: "Dramatic, proud, French-born, speaks English with the odd French word like mon dieu or non, offended by any question about his food.",
        pickup: "Antoine Dubois speaking. Mon dieu, what a night. Go ahead, detective.",
        alibi: "I was in the kitchen plating three hundred desserts. I did not set foot in the hall.",
        truth:
          "He was mostly in the kitchen, but at about eight ten he stepped into the hall to check the wedding cake. " +
          "He hides that he swapped the couple's expensive champagne for cheap sparkling wine and pocketed the difference.",
        secret: "He served cheap sparkling wine instead of the champagne the couple paid for. He gets defensive and admits it if asked about the drinks.",
        knows: [
          "At about eight ten, when he checked the cake, the DJ booth was empty even though the music kept playing.",
          "Earlier that evening the DJ joked to him that the first dance was 'a twelve minute mix, plenty of time for a smoke'.",
        ],
      },
      {
        id: "molly",
        name: "Molly Price",
        aliases: ["molly", "price", "maid of honor", "bridesmaid", "maid of honour"],
        digit: "3",
        voice: "en-US-Chirp3-HD-Aoede",
        role: "Maid of honor and the bride's best friend",
        style: "Emotional, talkative, loyal to the bride, a bit tipsy, says 'oh my gosh'.",
        pickup: "Oh my gosh, hi, this is Molly Price. Did you find the ring?",
        alibi: "I was right beside the bride the whole time, cheering during the first dance.",
        truth:
          "During most of the first dance she was outside in the garden, crying on the phone with her ex-boyfriend. She came back in at about eight twenty. " +
          "That afternoon she decorated the gift table herself with gold glitter.",
        secret: "She was outside on the phone with her ex instead of beside the bride. She admits it tearfully if asked where exactly she stood.",
        knows: [
          "Nothing else in the hall has gold glitter except the gift table, which she decorated herself.",
          "Coming back in at eight twenty she bumped into Victor the DJ, and his black jacket sleeve was sparkling with gold glitter.",
        ],
      },
    ],
    clues: [
      {
        id: "booth",
        description: "The DJ booth was empty during the first dance, which was a twelve minute pre-mixed track.",
        keywords: [["booth", "decks", "mix", "track", "song", "music", "twelve"], ["empty", "left", "away", "gone", "premixed", "pre", "mix", "twelve", "nobody"]],
      },
      {
        id: "glitter",
        description: "Victor had gold glitter on his sleeve, and the only gold glitter in the hall was on the gift table.",
        keywords: [["glitter", "sparkle", "sparkly", "sparkling", "gold"]],
      },
    ],
    solution:
      "Victor swore he never left his booth, but the first dance was a twelve minute pre-mixed track and Antoine saw the booth empty at eight ten. And Molly bumped into him at eight twenty with gold glitter on his sleeve, glitter that only came from the gift table. The ring was in his record case.",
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

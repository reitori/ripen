// The challenge: for some days, YouTube and Reddit are closed, except for videos that
// teach something and workouts to follow along with.
// This file only decides. It has no screen, disk or browser code, and like
// shared/links.js it goes by the link, the title and, if the browser gives them,
// the category and the channel. main/challenge.js does the closing.
import { SUBJECT, STUDY, TOPICS } from './link-topics.js';
import { judge, plain, readLink, readRule, searched, under, videoOf, weigh } from './links.js';

export const [MIN_DAYS, MAX_DAYS] = [1, 365];
/** The lengths to choose from, in days. */
// OPEN QUESTION: is two weeks the right one to start with, and are these the lengths you want to pick from? Any number of days can be typed in too.
export const LENGTHS = [[3, '3 days'], [7, '1 week'], [14, '2 weeks'], [30, '30 days']];
export const FIRST_LENGTH = 14;

/** A whole number of days that a challenge can take, or null. */
export function readDays(text) {
  const n = Number(String(text ?? '').trim() || NaN);
  return Number.isInteger(n) && n >= MIN_DAYS && n <= MAX_DAYS ? n : null;
}

/** Asking to end early only starts a wait. The challenge goes on meanwhile, and the person can still take it back. */
// OPEN QUESTION: is a day the right wait? It should be long enough for a weak moment to pass.
export const EARLY_WAIT = 24 * 3600e3;
/** When a challenge stops: at its end, or when the wait is over (`quits`), whichever comes first. */
export const endOf = (run) => Math.min(run.until, run.quits ?? Infinity);
/** In its last day a challenge is over before a wait would be. */
export const canQuit = (run, now) => !run.quits && run.until - now > EARLY_WAIT;

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
/** "13 days", "5 hours" or "12 minutes" until `until`, rounded up. */
export function timeLeft(until, now) {
  const min = Math.max(1, Math.ceil((until - now) / 60000));
  if (min < 60) return count(min, 'minute');
  return min <= 24 * 60 ? count(Math.ceil(min / 60), 'hour') : count(Math.ceil(min / 1440), 'day');
}

// ---- What is educational ----------------------------------------------------
const words = (text) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${text.trim().split(/\s+\|\s+/).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
const hits = (title, re) => new Set([...title.matchAll(re)].map((m) => m[0])).size;

const between = (low, n, high) => Math.max(low, Math.min(high, n));

/** Channels where everything teaches something. Known only when the browser lets Ripen read them. */
// OPEN QUESTION: which channels should always stay open in a challenge? These are my picks: lessons and courses first, then shows that explain things. Channels that mostly entertain, such as Mark Rober and ElectroBOOM, are left out on purpose, so there each title counts.
const CHANNELS = words(`mit (?:opencourseware|open learning|ocw) | mitx(?: videos)? | mitocw | alexander amini | stanford ?online | yale ?courses | harvard university | cs50 | nptel.* | gresham college | institute for advanced study | the royal institution | lectures by walter lewin.*
  | khan academy.* | the organic chemistry tutor | professor leonard | michel van biezen | patrickjmt | nancypi | blackpenredpen | eddie woo | dr\\. trefor bazett | professor dave explains | bozeman science | crashcourse | freecodecamp\\.org | neso academy | all about electronics | the engineering mindset | jeff hanson | ali hajimiri | behzad razavi.* | long kong | ben eater
  | brian douglas | steve brunton | 3blue1brown | andrej karpathy | statquest with josh starmer | deeplearningai | abdul bari | flipping physics | socratica | michael penn | dr peyam | brithemathguy | mathologer | stand-up maths | numberphile2? | computerphile | sixty symbols | periodic videos | welch labs | reducible | tyler dewitt | amoeba sisters | ninja nerd | osmosis.* | armando hasudungan | cognito | freesciencelessons
  | corey schafer | sentdex | tech with tim | traversy media | programming with mosh | web dev simplified | the coding train | fireship | the cherno | eevblog2? | greatscott! | afrotechmods | the efficient engineer | sabin civil engineering | lesics | branch education | practical engineering | real engineering
  | veritasium | vsauce | kurzgesagt.* | smartereveryday | ted-ed | scishow(?: space| psych)? | minutephysics | minuteearth | be smart | it's okay to be smart | pbs (?:space time|eons|terra) | nova pbs official | deep look | physics girl | steve mould | looking glass universe | up and atom | domain of science | scienceclic english | real science | astrum | cool worlds | anton petrov | history of the (?:universe|earth) | sabine hossenfelder | two minute papers | nasa goddard
  | cgp grey | wendover productions | half as interesting | polymatter | economics explained | reallifelore | geography now | tom scott | art of the problem | asianometry | new mind | curious droid | oversimplified | extra history | historia civilis | history matters | kings and generals | epic history(?: tv)? | the armchair historian | langfocus | joe scott | the action lab | networkchuck | megaprojects | sideprojects | startalk | isaac arthur | floatheadphysics | sandrhoman history | historymarche | simple history | geography by geoff | flammable maths | zach star | andy math | how history works
  | the b1m | today i found out | the operations room | institute of human anatomy | invicta | modern mba | mark felton productions | usefulcharts | big think | religionforbreakfast | money & macro | toldinstone | tierzoo | miniminuteman | the plain bagel | bizarre beasts | alexander bromley | animalogic | languagejones | timeline - world history documentaries | the history guy.* | city beautiful | casual geographic | biographics | geographics | big old boats | drachinifel | indently
  | nick chapsas | core dumped | low level | upir | dr geoff lindsey | casual navigation | knowledgia | voices of the past | the great war | military (?:aviation history|history visualized) | gdquest | javascript mastery | powercert animated videos | north 02 | olly richards | audio university | brackeys | railways explained | very normal | chronicle - medieval history documentaries | plainly difficult | extinctzoo | tasting history with max miller | stewart hicks | general knowledge | alternatehistoryhub | dan davis history | real time history
  | undecided with matt ferrell | coldfusion | dr\\. becky | primal space | simon clark | arvin ash | the thought emporium | dr ben miles | plasma channel | lindsay nikole | ziroth | engineezy | chubbyemu | james bruton | learn linux tv | devops toolbox | t\\. folse nuclear | bobbybroccoli | melodysheep | everyday astronaut | tom stanton | journey to the microcosmos | christian lempa | modern software engineering | rational animations | mentour (?:pilot|now!) | robwords | jago hazzard | rmtransit | 12tone | adam neely | bbc learning english.* | english with lucy | easy (?:german|spanish|french|italian|japanese|korean)`);
const isLessons = (channel) => { const name = plain(channel); return !!name && name.match(CHANNELS)?.[0] === name; };

/** What only a lecture or a course says about itself. MIT's own numbers, such as 6.002, are among them. */
const LECTURE = words(`lectures? | lect?\\.? ?-? ?\\d+\\w? | lecturer | prof(?:essor|\\.)? \\w+ \\w+ | course at | recitation | rec \\d+ | open ?course ?ware | (?:mit )?ocw | mitx | edx | coursera | nptel | cs50\\w* | khan academy | crash course | (?:full|complete|free|university|college|online|video|intro(?:ductory)?|beginner'?s?) (?:\\w+ ){0,2}course | course (?:introduction|overview|outline) | mod(?:ule)?[- ]?\\d+ lec[- ]?\\d+
  | mit (?:res\\.?)?\\w{0,3}\\d*\\.\\w*\\d+\\w* | 6\\.002x? | \\d{1,2}\\.\\d{2,3}x | (?:cs|ee|ece|eecs|math|phys(?:ics)?|chem) ?\\d{2,3}[a-z]? | problem set \\d* | worked examples? | (?:solved|practice) problems? | seminar | colloquium | masterclass | bootcamp`);
/** Lectures go by numbers: "21. Periodic Lattices", "17.3 Center of Mass", "L2.3 Interferometers" and "14.2.1 Memory" at MIT, or just "Week 8". Hardly any other video starts like this. */
const COURSEWORK = /^\d{1,2}[a-z]?[.:] ?(?=[a-z])|^\d{1,2}\.\d{1,2}:? (?:- )?(?=[a-z])(?!million|billion|hours?|inch|k\b|magnitude|lbs?\b|x\b)|^\d+\.\d+\.\d+:? |^(?:mega-)?(?:l|r|s|lec|rec|ses|class)\.? ?\d+(?:[.-]\d+)*\.?:? (?=[a-z|])|^(?:week|lecture|section|class|lesson|unit|chapter) \d+[a-z]?$|\| mit /g;
/** And these are used elsewhere too: "Chapter 5: Cells", "Quotient Rule, Ex 2", "Limits (3 of 12)". */
const NUMBERED = /^(?:unit |ch(?:apter|\.)? ?|lesson |week |topic |session |tutorial )?\d+(?:\.\d+)*[a-z]?(?:\.|:| ?[-|)]) ?(?=[a-z])|\((?:part )?\d+ of \d+[):]|\b(?:lesson|chapter|unit|topic|tutorial|exercise|module|ex\.?|example|problem|quiz) #?\d+/g;
/** How a lesson talks about its subject. */
const TEACHES = words(`explained | explanation | intro(?:duction)? to | introduction | basics | fundamentals | principles? | propert(?:y|ies) of | definition | derivation | derive | deriving | solved | solution | solving | solve | examples? | exercises? | equations? | formulas? | method | analysis | calculat(?:e|ing|ion) | proof | theorem | theory | law of | laws of | configuration | function | functions | characteristics | conversion of | construction of | classification of | working of | what is(?: an?)? | how to (?:find|solve|calculate|derive|use|prove) | (?:part )?\\d+/\\d+ | continued | (?:exam|quiz|midterm|final) review | visuali[sz]ed | demonstrated | using | from scratch`);
/** The words of circuits and of the sciences around them, which the list for sessions doesn't have. */
const SCIENCE = words(`circuits? | (?:analog|digital|power|basic) electronics | electronics (?:tutorial|for beginners|basics) | electrical engineering | electric(?:al)? (?:fields?|potential|circuits?|current|flux) | kirchhoff'?s? | kvl | kcl | ohm'?s law | op[- ]?amps? | operational amplifiers? | amplifiers? | resistors? | resistivity | (?:load|series|parallel|equivalent|internal|input|output) resistance | capacit(?:ors?|ance) | induct(?:ors?|ance) | impedance | phasors? | transistors? | mosfets? | bjts? | jfets? | cmos | diodes? | rectifiers? | rl?c | rlc | thevenin'?s? | norton'?s? (?:theorem|equivalent)
  | voltages? | (?:voltage|current|dependent|controlled) sources? | source transformation | super ?(?:node|mesh) | zener | photodiodes? | led driver | pwm | pulse width modulation | butterworth | 555 timer | root mean square | power factor | (?:buck|boost) converters? | h[- ]bridge | [ds]ram | cache memory | multimeter | oscilloscope | breadboard
  | nod(?:e|al) (?:voltage|analysis|method) | mesh (?:current|analysis) | superposition | small[- ]signal | voltage dividers? | logic gates? | flip[- ]?flops? | combinational | boolean | karnaugh | k-?maps? | adders? | multiplexers? | state machines? | semiconductors? | pn junction | (?:negative|positive) feedback | oscillators? | multivibrators? | schmitt | comparators? | clippers? | clampers? | ripple | two[- ]port | sinusoids? | (?:periodic|orthogonal|even|odd|continuous|discrete)(?: and \\w+| time)* signals? | shift registers? | (?:de|en)coders? | (?:mealy|moore) | (?:finite )?automat(?:a|on) | [nd]fa | bode plots? | transfer functions? | (?:low|high|band)[- ]pass | (?:active|passive|rc|digital|kalman) filters? | adc | dac | verilog | vhdl | fpga | microcontrollers?
  | (?:pre-?)?(?:algebra|calculus) | trigonometry | eigen\\w+ | thermodynamics | kinematics | quantum mechanics | electromagnetism | (?:organic|inorganic|physical|general) chemistry | biochemistry | mitosis | meiosis | cell (?:division|cycle|structure) | photosynthesis | anatomy (?:and|&) physiology | operating systems? | virtual memory | computer architecture | data structures? | algorithms? | compilers? | machine learning | deep learning | neural networks? | (?:micro|macro)economics | gcse | a[- ]levels?
  | linear algebra | laplace | fourier | z-transform | convolution | signals and systems | control (?:systems|theory) | vectors? | matri(?:x|ces) | determinants? | limits (?:of|at|and) | theorems? | proofs? (?:of|by|that|for) | (?:arithmetic|geometric|convergent|taylor|power|infinite) (?:sequences?|series) | linear transformations? | null ?spaces? | phase plane | odes? | pdes? | (?:quotient|product|chain|power) rule | implicit differentiation | (?:partial )?derivatives? | integration by | divergence | parabolas? | (?:rational|algebraic) expressions? | random variables? | standard deviation | variance | word problems? | decimals | logarithms? | exponential functions? | fractions? | factoring | trig(?:onometric)? | conics? | graph theory | topology | set theory | number theory | group theory | combinatorics | (?:convex|constrained) optimization | gradients? | markov | bayes(?:ian)?
  | newton'?s | momentum | torque | (?:static|kinetic) friction | (?:kinetic|potential) energy | conservation of | cent(?:er|re) of mass | (?:angular|relative) (?:velocity|impulse|acceleration) | projectile motion | snell'?s | diffraction | optics | electric charge | vsepr | (?:special|general) relativity | electro\\w+ | magnet(?:ic|ism) | gauss'?s? | maxwell'?s? | faraday'?s? | ampere'?s? | schrodinger | wave ?functions? | entropy | enthalpy | equilibrium | molar(?:ity)? | molecul(?:e|es|ar) | orbitals? | acids? | redox | oxidation | stoichiometry | (?:chemical|displacement|combustion) (?:equations?|reactions?) | thermochemistry | enzymes? | dna | rna | proteins? | recursi(?:on|ve) | binary (?:search|trees?|numbers?|addition) | turing machines? | big o | arrays? | pointers? | linked lists? | hash(?:ing| tables?| maps?) | sorting | dynamic programming | shortest paths? | divide and conquer | system calls? | page ?rank | transformers? | (?:self|multi-head)[- ]attention | llms? | reinforcement learning | gradient descent | backpropagation`);
/** Shows that explain things and put their own name into the title. */
const SHOWS = words(`computerphile | numberphile | eev ?blog | eevblab | smarter every day | scishow | ted-ed | crash ?course | deep look | pbs (?:space time|eons|digital studios) | nova | kurzgesagt | 3blue1brown | veritasium | two minute papers | minute ?physics | minute ?earth | khan academy | extra (?:history|credits history) | real engineering | practical engineering | oversimplified | nasa goddard | sixty symbols | periodic videos | bbc learning english | 6 minute english`);
/** How a video that explains something is called. */
const EXPLAINS = words(`explained(?: \\w+)? | explain(?:s|ing)? | explanation | explainer | tutorials? | lessons? | courses? | masterclass | documentary | understand(?:ing)? | visuali[sz](?:ed|ation) | illustrated | animated history | simulat(?:ion|ing|ed) | experiments? | demonstration | demo | myths? | misconceptions? | paradox | step[- ]by[- ]step | for (?:beginners|dummies) | from scratch | in (?:\\d+|one|two|five|ten) (?:minutes?|seconds) | in (?:\\d+ )?(?:levels|seconds) of difficulty | guide to | intro(?:duction)? to | (?:the )?basics | fundamentals | learn (?!colou?rs)\\w+
  | how (?!to|i|my|we|this|not|he|she)[\\w'’$-]+ | how to (?:build|make|solve|calculate|code|program|write|use|draw|read|speak|learn|prove|derive|find|design|install|create|solder|wire|measure|count|memori[sz]e|study|remember|pronounce|say)
  | why (?!i|i'm|my|he|she|am)[\\w'’$-]+ | what (?:is|are|was|were|does|do|did|if|would|makes|made|causes|caused|happens|happened|really|exactly) | where (?:do|does|did|is|are) | when (?:did|will|does) | who (?:was|were|invented|discovered|built) | which (?:is|came|planet|country) | (?:do|does|did|is|are|can|could|will) (?:we|you|animals|humans|plants|the|there|it|time|light|space)
  | (?:the )?(?:science|physics|math(?:s|ematics)?|chemistry|biology|geometry|engineering|psychology|economics|philosophy|history|evolution|origins?|anatomy|mystery|discovery|invention|birth|structure|theory|problem) (?:of|behind|with) | the (?:entire|whole|complete|full|brief|short|strange|surprising|untold|real|hidden) (?:history|story|science|reason|origins?) | a (?:brief|short|quick) (?:history|introduction|guide|look)`);
/** What there is to know about: nature, numbers, machines, code, history, places, language and ideas. */
const KNOWLEDGE = words(`universe | wormholes? | warp drives? | astronauts? | weightless(?:ness)? | zero[- ]g | atmospheres? | infrared | (?:sun|star|moon|day|ultraviolet) ?light | light | waves? | sound | energy | hypothesis | slit | magnets? | galax(?:y|ies) | black holes? | (?:exo)?planets? | planetary | solar (?:system|panels?|power|eclipse) | the (?:moon|sun) | mars | venus | mercury | jupiter | saturn(?:'s)? | uranus | neptune | pluto | asteroids? | comets? | meteors? | supernovas? | nebulas? | (?:neutron|dying|dead|binary) stars? | stars | milky way | andromeda | (?:outer|deep) space | space(?:time|craft| station| telescope| travel| elevator) | telescopes? | hubble | james webb | cosm(?:ic|os|ology|ological) | astronom(?:y|ers?|ical) | big bang | dark (?:matter|energy) | gravit(?:y|ational) | light ?years? | speed of (?:light|sound) | (?:nuclear|atomic|hydrogen) (?:\\w+) | atoms? | electrons? | protons? | neutrinos? | particles? | photons? | isotopes? | radioactiv(?:e|ity) | radiation | fusion | plasma | lasers? | entangle(?:d|ment) | time dilation | dimensions? | string theory | multiverse | quantum | physics | physicists? | scien(?:ce|tific|tists?) | chemistry | chemicals? | elements? | periodic table | crystals? | metals? | (?:liquid|solid) \\w+ | uranium | plutonium | mercury | biology | biological
  | evolution(?:ary)? | evolved? | dinosaurs? | fossils? | species | extinct(?:ion)? | mammals? | insects? | ants? | bees? | sharks? | octopus(?:es)? | whales? | birds? | fungi | fungus | mushrooms? | plants? | trees? | fly | flies | parasites? | ecosystems? | animals? | snakes? | spiders? | frogs? | mammoths? | metamorphosis | humanity | humankind | ancestors? | snowflakes? | human (?:body|brain|eye|heart|evolution|genome) | (?:the|your|our) (?:brain|body|heart|eyes?|immune system|gut|lungs|liver|kidneys?|cells?|dna|blood|skin|bones|memory) | brains? | neurons? | neuro\\w+ | cells? | virus(?:es)? | bacteria(?:l)? | vaccines? | antibiotics | immun(?:e|ity) | cancer | alzheimer'?s | diseases? | pandemics? | plague | hormones? | anesthesia | medicine | medical | genes? | genetic(?:s|ally)? | genome | crispr | psycholog(?:y|ical) | cognitive | conscious(?:ness)? | sleep | dream(?:s|ing)? | memories | emotions? | pain
  | earth(?:'s)? | earthquakes? | volcano(?:es)?s? | tsunamis? | oceans? | climate(?: change)? | global warming | weather | tornado(?:es)?s? | hurricanes? | lightning | glaciers? | ice age | continents? | plate tectonics | geolog(?:y|ical) | rivers? | deserts? | mountains? | antarctica? | arctic | water | geography | borders? | countr(?:y|ies) | time zones? | maps? | cities | populations? | islands?
  | engineer(?:s|ing|ed)? | engines? | turbines? | rockets? | jet(?:s| engines?) | aircraft | airplanes? | planes? | helicopters? | ships? | boeing | airlines? | trains? | railways? | highways? | tanks? | pipelines? | oil | natural gas | asbestos | chernobyl | sensors? | leds? | voltage | regulators? | circuits? | terminal | submarines? | bridges? | dams? | tunnels? | skyscrapers? | concrete | steel | reactors? | batter(?:y|ies) | motors? | solder(?:ing)? | gears? | electric(?:al|ity)? | electronics? | power (?:grid|plants?) | semiconductors? | chips? | microchips? | cpus? | gpus? | processors? | transistors? | computers? | computing | internet | encryption | cryptography | cyber ?security | hack(?:ing|ers?) | robot(?:s|ics)? | a\\.?i\\.? | artificial intelligence | language models? | chatgpt | algorithms? | programming | programmers? | cod(?:e|ing) | software | web ?dev(?:elopment)? | html5? | css | javascript | typescript | python | rust | golang | java | kotlin | swift | php | ruby | c\\+\\+ | c# | sql | react | node(?:\\.?js)? | django | flask | git | github | apis? | docker | linux | arduino | raspberry pi | esp32 | pcb | cad | cnc | 3d print(?:ing|ed|er) | compilers? | operating systems? | servers? | databases?
  | math(?:s|ematics|ematical|ematicians?)? | numbers? | infinit(?:y|e) | primes? | pi | zero | fractals? | geometry | algebra | calculus | statistics | probability | equations? | theorems? | proofs? | puzzles? | riddles? | logic(?:al)? | logarithms? | triangles? | circles? | spheres? | symmetry | topology | chaos theory | game theory | (?:hardest|impossible|unsolved|math|physics|logic) (?:problems?|questions?|tests?|exams?) | monty hall | einstein(?:'s)? | newton(?:'s)? | feynman | tesla(?:'s)? (?:coil|turbine|valve) | darwin | euler(?:'s)? | gauss | archimedes | galileo | turing | hawking | bohr | curie | schrodinger(?:'s)? | heisenberg | aristotle | plato | socrates | nietzsche | kant | stoic(?:s|ism) | philosoph(?:y|er|ers|ical) | ethics | moral(?:ity)? | existential(?:ism)?
  | histor(?:y|ical|ians?|ic) | ancient | prehistoric | medieval | middle ages | bronze age | stone age | roman(?:s| empire| republic| army)? | rome | greeks? | greece | egypt(?:ian|ians)? | mesopotamia | sumerians? | persian? | byzantin(?:e|es) | constantinople | ottomans? | mongols? | genghis khan | alexander the great | julius caesar | napoleon(?:ic)? | vikings? | aztecs? | maya(?:n|ns)? | incas? | samurai | dynast(?:y|ies) | empires? | civili[sz]ations? | revolution(?:ary)? | crusades? | renaissance | feudal | colonial(?:ism)? | slavery | (?:world|cold|civil|vietnam|korean|punic|trojan|opium|hundred years'?|falklands|gulf) war | ww ?(?:1|2|i|ii) | d-day | battle of | siege of | treaty | soviet(?: union)? | ussr | nazi | archaeolog(?:y|ical|ists?) | pyramids? | titanic | neanderthals? | homo sapiens | centur(?:y|ies) | fortress(?:es)? | castles? | kingdoms? | kings? of | queens? of | (?:gulf|toyota|boer|crimean|peloponnesian) war
  | econom(?:y|ies|ics?|ists?) | inflation | supply chains? | gdp | recession | tariffs? | great depression | capitalism | communism | socialism | constitution | geopolitic(?:s|al) | democracy | languages? | linguistic(?:s)? | grammar | vocabulary | alphabets? | etymology | pronunciation | dialects? | accents? | verbs? | (?:english|spanish|french|german|japanese|chinese|korean|latin|italian|mandarin) (?:grammar|lesson|words|phrases|vocabulary|verbs|listening|for beginners) | literature | shakespeare | poetry | odyssey | mytholog(?:y|ical) | architecture | (?:art|music) (?:history|theory) | chords? | (?:guitar|piano|drawing|bass|violin|singing|painting|drum) lessons? | photoshop | illustrator | after effects | premiere pro | davinci resolve | lightroom | blender | figma | excel | cinema 4d | autocad | solidworks | fusion 360 | matlab`);
/** Places are in the titles of travel and news videos as well, so these only count next to a word that explains. */
const PLACES = words(`(?:china | japan | korea | india | russia | america | europe | africa | germany | france | britain | england | canada | australia | brazil | mexico | california)(?:'s)?`);
/** What videos that entertain have in their titles. */
const FUN = words(`pranks? | pranked | funn(?:y|iest) | hilarious | reacts | react(?:ing)? to | (?:my|first|live|funny|kids?|the internet'?s?) reactions? | reactions? (?:to|video|compilation) | memes? | parody | v?logs? | vlogmas | compilation | rants? | drama | asmr | (?:official )?trailers? | teaser | highlights | skit | comedy | stand[- ]?up | comedian | podcast | unboxing | haul | mukbang | (?<!coding )challenge | try not to | gone wrong | exposed | cringe | tiktoks? | haunted | ghosts? | lyrics? | official (?:music )?video | music video | remix | cover | full album | mixtape | feat\\.? | ft\\.? | karaoke | live (?:at|from|performance) | concert | my (?:mom|dad|wife|husband|boyfriend|girlfriend|ex|life|day|crush|kids?|son|daughter|dog|cat)
  | girlfriend | boyfriend | nba | nfl | wwe | ufc | mlb | tier list | ranking | full movie | movies? | netflix | tv show | anime | disney | marvel | star wars | celebrit(?:y|ies) | (?:broke|breaks) the internet | taylor swift | kanye | drake | kardashians? | (?:logan|jake) paul | pewdiepie | k-?pop | bts | blackpink | rappers? | influencers? | youtubers? | mr ?beast | day in (?:the|my) life | (?:morning|night) routine | (?:room|house|home|studio) tour | gets? lectured | lectur(?:es|ed|ing) (?:his|her|my|a|the|their|on air|me|him|us) | storytime | story time | update video | giveaway | q ?& ?a | ama | bloopers | behind the scenes | fails? | roast(?:s|ed|ing)? | (?:got|x[- ]?factor|idol) talent | got talent | (?:game|talk|late) shows? | danc(?:e|es|ing) | songs? | youtube channels? | fanbase | subscribers? | drunk | etiquette | weirdo? little | cursed | icebergs? | lost media | beef | streamers? | (?:movie |film )?\\(?(?:19|20)\\d\\d\\)? explained | ending explained | sailing | fortnite | minecraft | roblox | gta | lego | nerf`);
/** Buying, getting rich and getting better: about things and oneself, not about a subject. */
const SELLS = words(`(?:(?:honest|full|in-depth|long[- ]term|product|my|quick) )?reviews? | hands[- ]on | first (?:look|impressions?) | worth (?:it|buying|the money) | (?:should you|don't|to|before you) buy | buy(?:ing)? | bought | cheap(?:est)? | expensive | \\$\\d[\\d,.]*[km]? | prices? | deals? | amazon | aliexpress | temu | gadgets? | i?phones? ?\\d* | ipads? | macbooks? | galaxy s?\\d+ | pixel \\d+ | airpods | samsung | huawei | oneplus | xiaomi | asus | smartphones? | laptops? | jailbreak | benchmarks? | leak(?:s|ed)? | ps5 | gaming pc | setup | vs\\.? (?:canon|nikon|sony|iphone|samsung|amd|intel) | sponsor(?:ed)? | trading | forex | crypto\\w* | bitcoin | binary options? | dropshipping | side hustles? | passive income | invest(?:ing|ors?|ments?)? | stocks? | robinhood | dividends? | millionaires? | billionaires? | (?:get|got|getting) rich | make money | (?:made|make|making|earn) \\$?[\\d,]+ | net worth | real estate | credit (?:cards?|score) | entrepreneurs?(?:hip)? | gary ?vee | marketing | sales
  | motivation(?:al)? | motivated | inspir(?:ing|ational) | mindset | discipline | habits? | hustle | success(?:ful)? | self[- ](?:improvement|help|love|care) | glow ?up | level up | (?:change(?:s|d)?|with|of|ruin(?:s|ed|ing)?) (?:your|my) life | (?:harsh )?truths? | stop (?:using|doing|selling|buying|being) | don't trust | services | life ?hacks? | hacks? | confidence | alpha | sigma | dating | attract(?:ive)? | flirt(?:ing)? | relationships? | marriage | breakups? | toxic | narcissists?t?(?:ic)? | zodiac | tarot | horoscope | astrology | chakras? | manifest(?:ing|ation)? | spiritual(?:ity)? | meditation | healing | affirmations? | frequenc(?:y|ies) \\d+ | jesus | christ(?:ian|ians)? | bible | god(?:'s)? | allah | islam(?:ic)? | quran | satan | demons? | angels? | prayers? | pray | church | sermons? | pastor | prophe(?:t|cy|cies|tic) | rapture | end times | atheis(?:m|t) | conspiracy | flat earth(?:ers?)? | illuminati | ufos? | aliens? | bigfoot | nasa (?:hid\\w*|tampers) | unexplained | paranormal | near[- ]death
  | makeup | make-up | hair(?:styles?|cut)? | nails? | nail art | skin ?care | outfits? | fashion | thrift | jewelry | recipes? | home ?made | pizza | bread | pie | cook(?:ing|ed)? | bak(?:e|ing|ed) | cakes? | cookies | chicken | dinner | kitchen | food | restaurants? | eat(?:ing|s)? | decor(?:ation|ations|ating)? | furniture | clean(?:ing)? (?:my|your|with|routine) | organi[sz](?:e|ing) | crochet(?:ing)? | knit(?:ting)? | sew(?:ing)? | crafts? | diy | scrapbook\\w* | planner | slime | squish(?:y|ies) | play-?doh | colou?ring | (?:learn )?colou?rs (?:for|with) | for (?:kids|toddlers|children|babies) | nursery rhymes? | (?:finger family|abc|kids|phonics) songs? | kids | toddlers? | baby | bab(?:y|ies) | toys? | dolls? | barbie | peppa pig | paw patrol | cocomelon | weight loss | lose (?:weight|belly fat|fat) | keto | diet | calories | supplements? | wedding | christmas | halloween | valentine'?s? | tattoos? | camp(?:ing|er) | fish(?:ing)? | hunt(?:ing)? | guns? | rifles? | pistols? | ammo | shooting | my car | super ?cars? | car (?:review|show|meet|chase|crash(?:es)?) | trucks? | motorcycles? | horsepower | burnout | detailing`);
/** The news of the day, crime and politics. */
const NEWS = words(`breaking | news | latest | live updates? | exclusive | interview(?:s|ed)? (?:with|w/) | press conference | election | president | trump(?:'s)? | biden(?:'s)? | obama | clinton | kamala | harris | putin(?:'s)? | zelensky\\w* | netanyahu | modi | musk(?:'s)? | prime minister | minister | senat(?:e|or)s? | congress(?:man|woman)? | republicans? | democrats? | liberals? | conservatives? | maga | woke | feminis(?:t|ts|m) | immigrants? | border patrol | police | cops? | arrest(?:s|ed)? | bodycam | killed | killers? | murder(?:s|ed|er|ers)? | serial killers? | missing | kidnapp\\w+ | true crime | cold case | crime | prison | jail | trial | court | lawsuit | sued | scandal | controvers(?:y|ial) | scam(?:s|mers?|med)? | protests? | ceasefire | hamas | gaza | israel\\w* | ukrain\\w+ | hostages? | debate | debunk(?:s|ed|ing)? | critiques? | destroy(?:s|ed)? \\w+ | slams? | owns? | shocking`);
/** Loud words. Teachers use them too, but not as often. */
const LOUD = words(`insane | insanely | crazy | crazy(?:iest)? | craziest | epic | unbelievable | scar(?:y|iest) | creepy(?:iest)? | terrifying | worst | best | ultimate | perfect | awesome | amazing | cool(?:est)? | secrets? | top \\d+ | \\d+ (?:things|signs|times|people|mistakes|ways|tips|reasons|facts) | s\\d+ ?e\\d+ | dark history | gear | official | (?:i|we) (?:tried|spent|found|got|went|played|asked|quit)`);
/** How much each category that YouTube files videos under speaks for something to learn from. */
const FILED = { Education: 1.5, 'Science & Technology': 0.5, 'Howto & Style': -1.5, 'News & Politics': -2, 'Nonprofits & Activism': -1, Entertainment: -2, Gaming: -5, Comedy: -4, Music: -4, Sports: -4, 'Film & Animation': -2.5, 'People & Blogs': -0.5, 'Pets & Animals': -2.5, 'Travel & Events': -3, 'Autos & Vehicles': -3 };
/** Topics that nothing educational comes from, and AI Doom and Feeling Behind, which only a lecture is allowed to be about. */
const [NEVER, DREAD] = [['games', 'adult', 'shows', 'gossip', 'shopping'], ['doom', 'behind']].map((ids) => TOPICS.filter((t) => ids.includes(t.id) && t.sure));

/** What the words of a title say: how much it looks like a lecture, and how much like any other video that explains something. */
export function hints(own, read) {
  const name = plain(own);
  const sound = read ? read(own) : { learn: 0, music: 0, games: 0, sports: 0 };
  const [fun, sells, news, loud] = [FUN, SELLS, NEWS, LOUD].map((re) => hits(name, re));
  const against = between(0, sound.games, 3) + between(0, sound.music + 1, 3) + between(0, sound.sports, 3) + (NEVER.some((t) => weigh(t, name)[0] >= 2) ? 3 : 0) + 4 * Math.min(2, fun);
  const says = hits(name, SHOWS) + hits(name, LECTURE) + hits(name, COURSEWORK); const science = hits(name, SCIENCE); const subject = Math.min(3, (SUBJECT.test(name) ? 1 : 0) + science); const numbered = hits(name, NUMBERED) > 0;
  const study = STUDY.test(name); const teaches = hits(name, TEACHES) > 0;
  // A subject such as Linux or ancient Rome makes no lecture, unless something says that it is taught.
  const lecture = !says && !science && !numbered && !(subject && (study || teaches)) ? -9
    : (says ? 4 : 0) + (says > 1 ? 1 : 0) + subject * 1.5 + (study ? 1 : 0) + (numbered ? 1.5 : 0) + (teaches ? 1 : 0) + between(-2.5, sound.learn * 0.6, 2) - Math.min(4, 2 * (sells + news));
  const explains = hits(name, EXPLAINS) + (study ? 1 : 0); const known = hits(name, KNOWLEDGE) + subject + (hits(name, EXPLAINS) ? Math.min(1, hits(name, PLACES)) : 0);
  const lesson = (explains || known ? 0.1 : -0.75) + 1.25 * Math.min(2, explains) + Math.min(2.5, known) + between(-3, sound.learn * 0.75, 3) - Math.min(6, 2 * sells + 2 * news) - Math.min(1.5, 0.75 * loud) - (DREAD.some((t) => weigh(t, name)[0] >= 2) ? 3 : 0);
  return { lecture: lecture - against, lesson: lesson - against };
}

/** Where readTaught() is sure enough: with only the title to go by, and with what YouTube says about the video. */
const [ALONE, WITH_MORE] = [-0.7, 0];
/**
 * How much a video looks educational. From BAR on it stays open. `tags` are the words it was given on YouTube.
 * `read` is readTitle in main/titles.js. Without it only the lists above count.
 */
export function learnScore({ title, category = null, channel = '', tags = [] }, read) {
  const own = title.replace(/ - YouTube$/, '');
  if (!plain(own)) return 0;
  if (isLessons(channel)) return 9;
  const { lecture, lesson } = hints(own, read);
  const taught = read?.taught ? BAR + read.taught(own, { lesson, category, channel, tags }) - (category ? WITH_MORE : ALONE) : lesson + (FILED[category] ?? 0);
  return Math.max(lecture + (FILED[category] ?? 0), taught);
}
export const BAR = 2;
export const isEducational = (video, read) => learnScore(video, read) >= BAR;

// ---- What is a workout ------------------------------------------------------
/** Kinds of training, and the ways a video to follow along with is called. */
const TRAINING = words(`(?:home|full|total)?[- ]?(?:body)? ?work ?outs? | hiit | tabata | yoga | vinyasa | hatha | sun salutations? | pilates | stretch(?:es|ing)?(?: routine)? | cardio | calisthenics | barre | zumba | aerobics | qi ?gong | tai chi | kettlebells? | dumbbells? | resistance bands? | foam roll(?:ing|er) | warm[- ]?ups? | cool[- ]?down | mobility | (?:strength|circuit|interval|bodyweight|core|weight|marathon) training | (?:low|no) impact | no equipment | (?:upper|lower|full|total)[- ]body strength | physical therapy | physio(?:therapy)? | (?:guided|treadmill) (?:run|walk|jog) | walk at home | indoor (?:walk|cycling|walking) | spin class | dance fitness
  | exercises | (?:abs?|core|leg|arm|glutes?|booty|back|chest|shoulder|tricep|bicep|posture|breathing|knee|hip|ankle|neck|wrist)s? (?:exercises?|routine|burn|day) | burpees? | lunges? | planks? | push[- ]?ups? | pull[- ]?ups? | chin[- ]?ups? | squats? | deadlifts? | bench press | overhead press | (?:barbell|dumbbell|bent[- ]over|cable) rows? | hip thrusts? | muscle[- ]?ups? | handstands? | (?:front|pistol) squats? | bicep curls? | lateral raises? | dips`);
/** To do it at once, or to do it right. One of these, or a length such as "20 min", makes it a video to train with. */
const FOLLOW = words(`yoga | vinyasa | pilates | hiit | tabata | calisthenics | (?:\\d+|one|two|five|ten|fifteen|twenty|thirty|forty)[- ]?(?:min(?:ute)?s?|mins?|sec(?:ond)?s?|hours?)\\.? | follow[- ]?along | with me | at home | home | routine | full (?:body|class|workout) | total body | upper body | lower body | class | session | sequence | flow | practice | day \\d+ | week \\d+ | (?:for|absolute|total) (?:beginners?|seniors|runners|women|men|back pain|sciatica|flexibility|posture|sleep|the splits) | beginners?(?:'s?)? | intermediate | advanced | no equipment | no repeat | low impact | standing | warm[- ]?up | cool[- ]?down | morning | bedtime | evening | guided | drills? | program
  | form | proper(?:ly)? | correct(?:ly)? | technique | how to | tutorial | guide | tips | learn | perfect | best | do it right | progressions? | mistakes? | exercises | stretch(?:es|ing)? | explained | (?:do|try) (?:these|this) | (?:for|to) (?:bigger|stronger|better|improve|fix|relieve|build|strengthen)`);
/** Watching others train, and what else uses these words. */
const WATCHING = words(`v?logs? | vlogmas | vlogmay | behind the scenes | my (?:\\w+ ){0,3}(?:work ?outs?|routine|cut|bulk|diet|gym|physique|training) | (?:i|we) (?:tried|did|trained|survived|worked|attempted) | (?:i|we) .{1,30} for (?:\\d+|a|one) (?:days?|weeks?|months?|years?) | tr(?:y|ies|ied|ying) (?:\\w+ ){0,4}workouts? | transformations? | journey | before (?:and|&) after | what i eat | full day of eating | eating | day in (?:the|my) life | motivation(?:al)? | inspiration | beast mode | compilation | fails? | pranks? | pretend(?:s|ed|ing)? | react(?:s|ion|ions|ing)? | critiques? | exposes? | exposed | drama | beefs? | funny | cringe | podcast | interview | documentary | competition | contest | olympia | world records? | posing | physique update | check[- ]?in | celebrit(?:y|ies) | influencers? | models? | anatoly | powerlifter | bodybuilders? train(?:s|ing)? | ranking | ranked | tier list | overrated | reviews? | unboxing | haul | q ?& ?a | ask me anything | storytime | asmr
  | music | remix | songs? | mix | playlist | megamix | album | choreography | coreograf[ií]a | recipes? | supplements? | hair | ears? | voice | bass | (?:final|home|true) stretch | match | hunters? | prediction | jeans | diet | stretch marks? | resolution | ride | cars? | bikes? | motorcycles? | engine | 3d print(?:ing|ed)? | pla | petg | filament | c\\+\\+ | python | javascript | java | excel | coding | drawing | lineart | piano | guitar | vocal | singing | embouchure | trading | gym (?:tour|leaders?|prank) | (?:pok[eé]mon|roblox|minecraft|simulator) | girls? | hot | sexy | see[- ]through | leggings | try[- ]on`);
/** "Day 7" of a yoga challenge, or 10 minutes of one, is a workout. The rest is people doing challenges. */
const CHALLENGE = /^(?!.*\b(?:day (?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b(?! challenge)|\d+[- ]?min)).*\bchallenge/;
/** Whether a video is there to work out with: a class, a routine to follow along or how to do an exercise right. Shows and vlogs about fitness are not. */
// OPEN QUESTION: are these the workout videos you meant? A video about training that isn't one to train with ("Is Cardio Killing Your Gains?") only stays open when it counts as educational.
export function isWorkout({ title, category = null }) {
  const name = plain(title.replace(/ - YouTube$/, ''));
  return !['Gaming', 'Music', 'Comedy', 'Autos & Vehicles', 'News & Politics', 'Film & Animation'].includes(category) && hits(name, TRAINING) > 0 && hits(name, FOLLOW) > 0 && !hits(name, WATCHING) && !CHALLENGE.test(name) && !NEVER.some((t) => weigh(t, name)[0] >= 2);
}

// ---- What is closed ---------------------------------------------------------
/** The ids that YouTube puts into links: which list a video is played from. */
const listOf = (url) => { try { return new URL(url).searchParams.get('list'); } catch { return null; } };

/**
 * What the person typed to leave open, the way it is kept: a video, a playlist or a
 * channel on YouTube, or a community or a post on Reddit. Null for anything else.
 */
// OPEN QUESTION: a whole site ("youtube.com") or a word ("physics") is refused here, so that the challenge can't be emptied in one go. Is that right?
export function readOpen(text) {
  const link = readRule(text)?.link;
  if (!link) return null;
  const url = /^https?:/i.test(text.trim()) ? text.trim() : `https://${text.trim()}`;
  const video = videoOf(url); const page = readLink(url);
  if (video) return `youtube.com/watch?v=${video}`;
  if (page.host === 'youtube.com') {
    const list = listOf(url);
    if (page.path === '/playlist' && list) return `youtube.com/playlist?list=${list}`;
    return /^youtube\.com\/(?:@[^/?#\s]+|channel\/[\w-]+)/.exec(link)?.[0] || null;
  }
  return /^reddit\.com\/r\/[\w-]+(?:\/comments\/\w+)?/i.exec(link)?.[0] || null;
}

/** Parts of YouTube without videos to watch. */
// OPEN QUESTION: YouTube Music stays open, since it plays songs and not videos. Music videos on YouTube itself are closed. Should YouTube Music close too?
const OTHER = ['music.youtube.com', 'studio.youtube.com'];
/** Whether the challenge has the say about this page. */
export function isIts(url) {
  const page = readLink(url);
  return !!page && !OTHER.includes(page.host) && ['youtube.com', 'youtube-nocookie.com', 'reddit.com', 'redd.it'].some((site) => under(page, site));
}

const ALL_BUT_VIDEOS = TOPICS.map((t) => t.id).filter((id) => id !== 'videos');
/**
 * Why the challenge closes this page, or null when it stays open. `page` is as in judge() in links.js,
 * and `open` is what the person leaves open. The answer is { why, sure }, and `sure` when the link alone says so.
 */
export function closes(page, open, read) {
  const { url, title, channelKey } = page;
  if (!isIts(url)) return null;
  const at = readLink(url); const list = listOf(url);
  if (open.some((rule) => (rule.includes('?list=') ? list === rule.split('?list=')[1] : under(at, rule) || channelKey?.toLowerCase() === rule.toLowerCase()))) return null;
  // OPEN QUESTION: all of Reddit is closed, study communities such as r/ECE and r/learnpython too. A single community can be left open by its link. Is that what you want?
  if (!under(at, 'youtube.com') && !under(at, 'youtube-nocookie.com')) return { why: 'reddit', sure: true };
  if (at.path.startsWith('/shorts')) return { why: 'short', sure: true };
  if (videoOf(url)) return isEducational(page, read) || isWorkout(page) ? null : { why: 'video', sure: false };
  if (at.host !== 'youtube.com') return { why: 'video', sure: true }; // YouTube TV and the like
  // The front page, channels, playlists and searches lead to the videos that are allowed, so these stay open, unless they are about games, shows and so on.
  // OPEN QUESTION: should YouTube's front page close as well? Then videos can only be opened from a link, a playlist or a search.
  const query = searched(url);
  if (query && (isEducational({ title: query }, read) || isWorkout({ title: query }))) return null;
  const found = judge({ url, title }, { linkMode: 'some', linkTopics: ALL_BUT_VIDEOS, linkBlock: [], linkAllow: [] }, new Set(), { read });
  return found && { why: query ? 'search' : 'page', sure: found.sure };
}

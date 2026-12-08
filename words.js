// The deck. Every word is abstract on purpose: a feeling, a quality, an idea or
// a state, never a thing you can point at. There are endless ways to draw each
// one, and endless ways to twist it. A leading "a", "an" or "the" is how the word
// is said in a sentence ("Don't you know what a lie looks like?"); it isn't drawn
// or typed. Format: "word|alias|alias". Aliases are accepted as correct guesses.

const RAW = `
love|romance|in love
hate|hatred
fear|scared|afraid|terror
anger|angry|rage|fury
joy|happiness|happy
sadness|sad|sorrow
grief|mourning|loss
surprise|surprised|shock
boredom|bored|boring
jealousy|jealous|envy
loneliness|lonely
hope|hopeful
pride|proud
shame|ashamed
guilt|guilty
regret|regrets|sorry
panic|anxiety|anxious
calm|calmness|serenity
confusion|confused
nostalgia
excitement|excited
embarrassment|embarrassed
awkwardness|awkward
stress|stressed|pressure
relief|relieved
curiosity|curious
greed|greedy
kindness|kind
cruelty|cruel
patience|patient
doubt|uncertainty
trust
betrayal|betrayed|backstab
loyalty|loyal
honesty|honest|truth
a lie|lies|lying
a secret|secrets
a promise|promises
a rumour|rumor|rumours|gossip
a grudge|grudges
a crush|crushes
a habit|habits
a mistake|mistakes|error
an excuse|excuses
an idea|ideas|thought
a dream|dreams
a nightmare|nightmares|bad dream
a memory|memories
a wish|wishes
a coincidence|coincidences
déjà vu|deja vu
time
fate|destiny
luck|lucky|chance
chaos|disorder|mess
order
balance
change
freedom|liberty
power|control
danger|risk
peace
justice|fairness
corruption
success|winning
failure|losing
ambition|ambitious
temptation|tempted
addiction|addicted
silence|quiet
noise|loud
speed|fast
distance|far
growth|growing
decay|rot|rotting
beauty|beautiful
ugliness|ugly
youth|young
old age|ageing|aging|elderly
childhood
adulthood|growing up
life|being alive
death|dying
birth|being born
the past|past
the future|future
the present|present|now
eternity|forever
infinity|infinite
nothing|nothingness|emptiness
everything
reality|real life
imagination|imagine
logic|reason
instinct|gut feeling
intuition
genius|clever|intelligence
stupidity|stupid
knowledge|wisdom
ignorance
mystery|unknown
magic
energy
gravity
heat|warmth
cold|coldness
darkness|dark
light|brightness
weather
home|homesick
belonging
friendship|friends
rivalry|rivals|competition
teamwork|team
leadership|leader
fame|famous
privacy|private
attention
respect
popularity|popular
peer pressure
procrastination|procrastinating
motivation|motivated
inspiration|inspired
laziness|lazy
effort|hard work
comfort|cosy|cozy
luxury
poverty|poor
wealth|rich|money
debt
progress
tradition
fashion|style
taste
manners|politeness|polite
rudeness|rude
gratitude|thankful|grateful
forgiveness|forgive
revenge|vengeance
sacrifice
courage|bravery|brave
cowardice|coward
confidence|confident
insecurity|insecure
vanity|vain
humility|humble
`;

export const WORDS = RAW.trim()
  .split('\n')
  .map((line) => {
    const [first, ...alt] = line.split('|').map((s) => s.trim()).filter(Boolean);
    const [, art = '', w] = first.match(/^(?:(a|an|the) )?(.+)$/);
    return { w, art, alt };
  });

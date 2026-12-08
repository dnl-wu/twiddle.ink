// The deck. Every word is a concrete thing a person can draw in 25 seconds
// and that the world would miss if it were removed.
// Format: "word|alias|alias". Aliases are accepted as correct guesses.

const RAW = `
shark
whale
octopus|squid
jellyfish
turtle|tortoise
snail
spider
butterfly|moth
bee|wasp|bumblebee
owl
penguin
flamingo
duck
chicken|hen|rooster
cat|kitten
dog|puppy
rabbit|bunny
mouse|rat
snake
frog|toad
giraffe
elephant
lion
horse|pony
cow
pig
sheep|lamb
crab
fish
dinosaur|trex|t-rex
sun
moon|crescent
star
cloud
rainbow
lightning|thunder|thunderbolt|lightning bolt
snowman
volcano
mountain|mountains
island
tree
flower|daisy|tulip|rose
mushroom|toadstool
cactus
leaf
apple
banana
pineapple
strawberry
cherry|cherries
watermelon
carrot
egg
pizza
cake|birthday cake
ice cream|ice cream cone|cone
cupcake|muffin
bread|loaf
cheese
donut|doughnut
popcorn
coffee|mug|cup of coffee
teapot|kettle
house|home
castle
lighthouse
church|chapel
tent
bridge
door
window
ladder
chair
bed
bathtub|bath|tub
toilet
lamp
candle
clock
key
lock|padlock
umbrella
glasses|spectacles|eyeglasses
hat
crown
shoe|sneaker|trainer
sock
glove|mitten
scarf
dress
shirt|t-shirt|tshirt
ring
necklace
watch|wristwatch
backpack|rucksack|bag
suitcase|luggage
phone|cellphone|mobile|smartphone|telephone
television|tv
camera
computer|laptop
book
pencil|pen
scissors
envelope|letter|mail
balloon
kite
guitar
piano
drum
trumpet
bell
gift|present
ticket
car
bus
bicycle|bike
train
airplane|plane|aeroplane
helicopter
rocket|spaceship
boat|ship|sailboat
anchor
tractor
skateboard
wheel
traffic light|stoplight
map
flag
heart
hand
eye
tooth
skeleton|skull
ghost
robot
alien
mermaid
dragon
king
astronaut
pirate
witch
angel
football|soccer ball|ball
basketball
trophy|cup
medal
sword
shield
bow|bow and arrow|arrow
hammer
saw
shovel|spade
bucket|pail
broom
toothbrush
comb|hairbrush
mirror
fork
spoon
knife
bottle
light bulb|lightbulb|bulb
battery
magnet
snowflake
fire|flame|campfire
bone
feather
spiderweb|web|cobweb
nest
`;

export const WORDS = RAW.trim()
  .split('\n')
  .map((line) => {
    const [w, ...alt] = line.split('|').map((s) => s.trim()).filter(Boolean);
    return { w, alt };
  });

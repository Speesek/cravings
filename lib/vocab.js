// Shared vocabulary between the menu reader (server) and the game (browser).

export const TAGS = new Set(("hot cold savory sweet salty tangy spicy smoky fruity nutty chocolate coffee " +
  "crispy crunchy soft creamy juicy saucy filling light snack indulgent comfort fresh familiar different " +
  "hands fork dip beef chicken pork seafood shellfish veg cheese raw grilled fried baked slow blended " +
  "bfast dessert drink strong").split(" "));

export const FAMILIES = ["snack", "coffee", "bfast", "burger", "hotdog", "pizza", "mexican", "latin", "bbq",
  "seafood", "asian", "steak", "sub", "sweets", "healthy", "wings", "chicken", "southern", "greek", "italian", "european"];

// Google place type -> our cuisine family (our own classification, safe to store)
export const TYPE_FAMILY = {
  pizza_restaurant: "pizza", pizza_delivery: "pizza",
  mexican_restaurant: "mexican", tex_mex_restaurant: "mexican", taco_restaurant: "mexican", burrito_restaurant: "mexican",
  latin_american_restaurant: "latin", brazilian_restaurant: "latin", peruvian_restaurant: "latin", cuban_restaurant: "latin",
  salvadoran_restaurant: "latin", colombian_restaurant: "latin", caribbean_restaurant: "latin", argentinian_restaurant: "latin",
  hamburger_restaurant: "burger", fast_food_restaurant: "burger", american_restaurant: "burger", bar_and_grill: "burger", pub: "burger",
  barbecue_restaurant: "bbq",
  seafood_restaurant: "seafood", fish_and_chips_restaurant: "seafood", oyster_bar_restaurant: "seafood",
  sushi_restaurant: "asian", japanese_restaurant: "asian", chinese_restaurant: "asian", thai_restaurant: "asian",
  vietnamese_restaurant: "asian", korean_restaurant: "asian", ramen_restaurant: "asian", asian_restaurant: "asian",
  indian_restaurant: "asian", indonesian_restaurant: "asian", filipino_restaurant: "asian", dim_sum_restaurant: "asian",
  hibachi_restaurant: "asian", noodle_shop: "asian", pho_restaurant: "asian",
  steak_house: "steak", fine_dining_restaurant: "steak",
  sandwich_shop: "sub", deli: "sub", hoagie_shop: "sub",
  chicken_restaurant: "chicken", fried_chicken_restaurant: "chicken", chicken_wings_restaurant: "wings",
  breakfast_restaurant: "bfast", brunch_restaurant: "bfast", diner: "bfast", bagel_shop: "bfast", pancake_restaurant: "bfast",
  italian_restaurant: "italian", pasta_shop: "italian",
  greek_restaurant: "greek", mediterranean_restaurant: "greek", middle_eastern_restaurant: "greek", lebanese_restaurant: "greek",
  turkish_restaurant: "greek", falafel_restaurant: "greek", gyro_restaurant: "greek",
  french_restaurant: "european", german_restaurant: "european", spanish_restaurant: "european", polish_restaurant: "european",
  vegan_restaurant: "healthy", vegetarian_restaurant: "healthy", salad_shop: "healthy", juice_shop: "healthy", acai_shop: "healthy",
  soul_food_restaurant: "southern", cajun_restaurant: "southern", southern_restaurant_us: "southern", southern_restaurant: "southern",
  hot_dog_restaurant: "hotdog", hot_dog_stand: "hotdog",
  coffee_shop: "coffee", cafe: "coffee", coffee_stand: "coffee", coffee_roastery: "coffee", tea_house: "coffee", cat_cafe: "coffee", dog_cafe: "coffee",
  bakery: "sweets", donut_shop: "sweets", dessert_shop: "sweets", dessert_restaurant: "sweets", ice_cream_shop: "sweets",
  confectionery: "sweets", pastry_shop: "sweets", cake_shop: "sweets", chocolate_shop: "sweets", candy_store: "sweets"
};

export const FOOD_TYPES = new Set(["restaurant", "food", "meal_takeaway", "meal_delivery", "bar", "bakery", "cafe", "coffee_shop",
  "food_court", "food_store", "ice_cream_shop", "dessert_shop", "donut_shop", "sandwich_shop", "deli", ...Object.keys(TYPE_FAMILY)]);

export function familyFromTypes(primary, types = []) {
  if (primary && TYPE_FAMILY[primary]) return TYPE_FAMILY[primary];
  for (const t of types) if (TYPE_FAMILY[t]) return TYPE_FAMILY[t];
  return null;
}
export function kindOf(family) { return family === "coffee" ? "coffee" : family === "sweets" ? "sweets" : "food"; }

// National/regional chains: one menu, reused at every location.
export const CHAINS = [
  ["starbucks", "Starbucks", /\bstarbucks\b/i], ["dunkin", "Dunkin'", /\bdunkin/i], ["dutch-bros", "Dutch Bros Coffee", /\bdutch bros/i],
  ["scooters", "Scooter's Coffee", /\bscooter'?s coffee/i], ["caribou", "Caribou Coffee", /\bcaribou coffee/i], ["tim-hortons", "Tim Hortons", /\btim hortons/i],
  ["biggby", "Biggby Coffee", /\bbiggby/i], ["krispy-kreme", "Krispy Kreme", /\bkrispy kreme/i], ["crumbl", "Crumbl", /\bcrumbl/i],
  ["mcdonalds", "McDonald's", /\bmcdonald'?s\b/i], ["chick-fil-a", "Chick-fil-A", /\bchick-?fil-?a\b/i], ["wendys", "Wendy's", /\bwendy'?s\b/i],
  ["burger-king", "Burger King", /\bburger king\b/i], ["taco-bell", "Taco Bell", /\btaco bell\b/i], ["subway", "Subway", /^subway\b/i],
  ["chipotle", "Chipotle", /\bchipotle mexican grill\b|^chipotle\b/i], ["panera", "Panera Bread", /\bpanera\b/i], ["wawa", "Wawa", /^wawa\b/i],
  ["sheetz", "Sheetz", /^sheetz\b/i], ["five-guys", "Five Guys", /\bfive guys\b/i], ["popeyes", "Popeyes", /\bpopeyes\b/i],
  ["kfc", "KFC", /^kfc\b|kentucky fried/i], ["zaxbys", "Zaxby's", /\bzaxby'?s\b/i], ["bojangles", "Bojangles", /\bbojangles\b/i],
  ["cookout", "Cook Out", /^cook ?out\b/i], ["sonic", "Sonic Drive-In", /\bsonic drive/i], ["arbys", "Arby's", /\barby'?s\b/i],
  ["jersey-mikes", "Jersey Mike's Subs", /\bjersey mike'?s\b/i], ["firehouse-subs", "Firehouse Subs", /\bfirehouse subs\b/i],
  ["jimmy-johns", "Jimmy John's", /\bjimmy john'?s\b/i], ["capriottis", "Capriotti's", /\bcapriotti'?s\b/i],
  ["dominos", "Domino's Pizza", /\bdomino'?s\b/i], ["pizza-hut", "Pizza Hut", /\bpizza hut\b/i], ["papa-johns", "Papa Johns", /\bpapa john'?s\b/i],
  ["little-caesars", "Little Caesars", /\blittle caesars\b/i], ["wingstop", "Wingstop", /\bwingstop\b/i],
  ["buffalo-wild-wings", "Buffalo Wild Wings", /\bbuffalo wild wings\b/i], ["applebees", "Applebee's", /\bapplebee'?s\b/i],
  ["chilis", "Chili's", /\bchili'?s grill|^chili'?s\b/i], ["olive-garden", "Olive Garden", /\bolive garden\b/i],
  ["texas-roadhouse", "Texas Roadhouse", /\btexas roadhouse\b/i], ["outback", "Outback Steakhouse", /\boutback steakhouse\b/i],
  ["longhorn", "LongHorn Steakhouse", /\blonghorn steakhouse\b/i], ["ihop", "IHOP", /^ihop\b/i], ["waffle-house", "Waffle House", /\bwaffle house\b/i],
  ["cracker-barrel", "Cracker Barrel", /\bcracker barrel\b/i], ["dennys", "Denny's", /\bdenny'?s\b/i], ["first-watch", "First Watch", /\bfirst watch\b/i],
  ["bob-evans", "Bob Evans", /\bbob evans\b/i], ["panda-express", "Panda Express", /\bpanda express\b/i], ["culvers", "Culver's", /\bculver'?s\b/i],
  ["shake-shack", "Shake Shack", /\bshake shack\b/i], ["smoothie-king", "Smoothie King", /\bsmoothie king\b/i],
  ["tropical-smoothie", "Tropical Smoothie Cafe", /\btropical smoothie\b/i], ["dairy-queen", "Dairy Queen", /\bdairy queen\b/i],
  ["baskin-robbins", "Baskin-Robbins", /\bbaskin/i], ["cold-stone", "Cold Stone Creamery", /\bcold stone\b/i], ["qdoba", "Qdoba", /\bqdoba\b/i],
  ["moes", "Moe's Southwest Grill", /\bmoe'?s southwest\b/i], ["raising-canes", "Raising Cane's", /\braising cane'?s\b/i],
  ["whataburger", "Whataburger", /\bwhataburger\b/i], ["in-n-out", "In-N-Out Burger", /\bin-n-out\b/i], ["jack-in-the-box", "Jack in the Box", /\bjack in the box\b/i],
  ["checkers", "Checkers", /^checkers\b|^rally'?s\b/i], ["hardees", "Hardee's", /\bhardee'?s\b/i], ["red-robin", "Red Robin", /\bred robin\b/i],
  ["golden-corral", "Golden Corral", /\bgolden corral\b/i], ["cheesecake-factory", "The Cheesecake Factory", /\bcheesecake factory\b/i],
  ["mission-bbq", "MISSION BBQ", /\bmission bbq\b/i], ["grotto-pizza", "Grotto Pizza", /\bgrotto pizza\b/i], ["fractured-prune", "Fractured Prune", /\bfractured prune\b/i]
];
// Chains that count as fast food (the rest of CHAINS are sit-down or coffee/dessert chains)
export const FAST_CHAINS = new Set(["mcdonalds", "chick-fil-a", "wendys", "burger-king", "taco-bell", "subway", "chipotle", "five-guys", "popeyes",
  "kfc", "zaxbys", "bojangles", "cookout", "sonic", "arbys", "jersey-mikes", "firehouse-subs", "jimmy-johns", "capriottis", "dominos", "pizza-hut",
  "papa-johns", "little-caesars", "wingstop", "panda-express", "culvers", "shake-shack", "qdoba", "moes", "raising-canes", "whataburger",
  "in-n-out", "jack-in-the-box", "checkers", "hardees", "dairy-queen", "wawa", "sheetz"]);
export function chainOf(name) {
  if (!name) return null;
  for (const [slug, label, re] of CHAINS) if (re.test(name)) return { slug, name: label };
  return null;
}

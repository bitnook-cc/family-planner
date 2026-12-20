# Recipes starter collection

Homebase Recipes ships a starter collection of 91 meal-prep recipes. A demo starts with
them, and a household with no recipes can add them all from the empty recipe list, then edit or
delete them like its own.

Each recipe was chosen from a popular recipe site and its rating checked on the recipe page in
December 2026: at least 4.5 out of 5 from at least 100 ratings for English-language sites, and at
least 4.3 from at least 30 ratings for the Austrian dishes, which come from Austrian and German sites
(where far fewer people rate recipes) and were translated into English. A few fish dishes were added
for variety with at least 4.5 from at least 30 ratings. The household doesn't eat coconut, so recipes
that depend on it were left out, and optional coconut was dropped from the rest. The ingredient amounts come from the
original; the summaries and method steps are our own short wording, and every recipe links to its
original, which has the full method, tips and photos. Tags use a fixed vocabulary (protein, diet, meal,
speed, style, cuisine), and `quick` (30 minutes or less) and `slow-cooked` (90 minutes or more) follow
the recipe's times.

Each recipe shows the photo from its source page (the page's own preview image), loaded from the
source site, for personal use; the recipe links back to the original.

The data lives in `packages/core/src/recipes/starterRecipes.json` (later batches, such as the 14 one-pot recipes, in `sets/*.json`); `starterRecipes.test.ts` checks every
recipe against the database limits and the tag vocabulary.

| Recipe | Source | Rating | Ratings | Tags |
|---|---|---|---|---|
| Aloo gobi | [Cook with Manali](https://www.cookwithmanali.com/aloo-gobi/) | 4.79 | 285 | vegan, vegetarian, gluten-free, dairy-free, lunch, indian, one-pan |
| Apricot dumplings (Marillenknödel) | [ichkoche.at](https://www.ichkoche.at/marillenknoedel-aus-topfenteig-rezept-3916) | 4.77 | 1,573 | vegetarian, snack, dinner, austrian, quick |
| Austrian meat patties (Faschierte Laibchen) | [gutekueche.at](https://www.gutekueche.at/faschierte-laibchen-rezept-7349) | 4.42 | 1,989 | beef, pork, dinner, lunch, austrian, oven, meatballs, dairy-free |
| Baked ham and pasta squares (Überbackene Schinkenfleckerl) | [gutekueche.at](https://www.gutekueche.at/ueberbackene-schinkenfleckerl-rezept-21383) | 4.53 | 2,901 | austrian, pork, dinner, pasta, bake, oven |
| Banana oatmeal muffins | [Well Plated](https://www.wellplated.com/banana-oatmeal-muffins/) | 4.82 | 596 | vegetarian, breakfast, snack, oven, american, quick |
| Beef and broccoli stir-fry | [Natasha's Kitchen](https://natashaskitchen.com/beef-and-broccoli/) | 4.97 | 2,093 | beef, dinner, chinese, rice, dairy-free, high-protein, quick |
| Beef broth with semolina dumplings (Grießnockerlsuppe) | [gutekueche.at](https://www.gutekueche.at/griesnockerlsuppe-rezept-5544) | 4.57 | 2,835 | austrian, beef, soup, lunch, dinner, slow-cooked |
| Black bean soup | [Downshiftology](https://downshiftology.com/recipes/black-bean-soup/) | 4.96 | 136 | legumes, vegan, gluten-free, dairy-free, lunch, dinner, soup, vegetarian, quick |
| Braised beef rolls (Rindsrouladen) | [gutekueche.at](https://www.gutekueche.at/rindsrouladen-rezept-29743) | 4.46 | 368 | beef, dinner, austrian, german, stew, slow-cooked |
| Butter chicken | [RecipeTin Eats](https://www.recipetineats.com/butter-chicken/) | 4.96 | 1,149 | chicken, dinner, curry, indian, gluten-free, high-protein |
| Cabbage and pasta squares (Krautfleckerl) | [ichkoche.at](https://www.ichkoche.at/omas-krautfleckerl-rezept-194360) | 4.52 | 1,166 | austrian, pork, lunch, dinner, pasta |
| Chana masala | [Swasthi's Recipes](https://www.indianhealthyrecipes.com/chana-masala/) | 4.97 | 738 | legumes, vegan, vegetarian, gluten-free, dinner, curry, indian |
| Chanterelle goulash (Eierschwammerlgulasch) | [ichkoche.at](https://www.ichkoche.at/schwammerlgulasch-rezept-3130) | 4.57 | 585 | vegetarian, dinner, stew, one-pan, austrian, quick |
| Cheese dumpling patties (Kaspressknödel) | [gutekueche.at](https://www.gutekueche.at/kaspressknoedel-rezept-2152) | 4.46 | 21,294 | austrian, vegetarian, lunch, dinner, quick |
| Cheesy chicken enchiladas | [Natasha's Kitchen](https://natashaskitchen.com/chicken-enchiladas-recipe/) | 4.94 | 402 | chicken, dinner, mexican, bake, oven, high-protein |
| Chia seed pudding | [Love and Lemons](https://www.loveandlemons.com/chia-seed-pudding/) | 4.77 | 242 | vegan, vegetarian, breakfast, snack, no-cook, gluten-free, dairy-free, quick |
| Chicken and bell pepper in cream sauce (Hühnergeschnetzeltes) | [gutekueche.at](https://www.gutekueche.at/huehnergeschnetzeltes-rezept-5994) | 4.49 | 5,533 | chicken, dinner, lunch, austrian, one-pan, high-protein |
| Chicken and root vegetable soup | [Downshiftology](https://downshiftology.com/recipes/chicken-soup/) | 4.97 | 415 | chicken, dinner, lunch, soup, gluten-free, dairy-free, american, quick |
| Chicken and vegetable stir fry with cashews | [Natasha's Kitchen](https://natashaskitchen.com/chicken-stir-fry-recipe/) | 4.96 | 671 | chicken, dinner, chinese, one-pan, high-protein, quick |
| Chicken fried rice | [RecipeTin Eats](https://www.recipetineats.com/chicken-fried-rice/) | 4.98 | 127 | chicken, dinner, lunch, chinese, rice, one-pan, dairy-free, quick |
| Chicken karahi | [Ministry of Curry](https://ministryofcurry.com/chicken-karahi/) | 4.62 | 132 | chicken, dinner, indian, curry, gluten-free, dairy-free, one-pan, quick |
| Chicken shawarma | [RecipeTin Eats](https://www.recipetineats.com/chicken-sharwama-middle-eastern/) | 4.99 | 600 | chicken, dinner, lunch, middle-eastern, wrap, high-protein, quick |
| Chicken tikka masala | [RecipeTin Eats](https://www.recipetineats.com/chicken-tikka-masala/) | 4.97 | 243 | chicken, dinner, indian, curry, gluten-free, high-protein |
| Classic beef chilli with bacon and beans | [Downshiftology](https://downshiftology.com/recipes/best-chili-recipe/) | 4.98 | 381 | beef, dinner, stew, american, gluten-free, dairy-free, high-protein |
| Classic turkey chilli | [Once Upon a Chef](https://www.onceuponachef.com/recipes/classic-turkey-chili.html) | 4.81 | 155 | turkey, lunch, dinner, stew, american, high-protein, dairy-free, slow-cooked |
| Creamy baked fish on potato gratin | [RecipeTin Eats](https://www.recipetineats.com/creamy-baked-fish-on-potato-gratin/) | 4.99 | 129 | fish, dinner, bake, oven, one-pan |
| Creamy turkey strips with bacon (Putengeschnetzeltes) | [gutekueche.at](https://www.gutekueche.at/putengeschnetzeltes-rezept-1179) | 4.53 | 7,744 | turkey, dinner, austrian, one-pan, high-protein |
| Crispy baked peanut tofu | [Minimalist Baker](https://minimalistbaker.com/baked-crispy-peanut-tofu/) | 4.8 | 180 | tofu, vegan, dairy-free, high-protein, dinner, oven, bowl, vegetarian |
| Dal makhani | [Swasthi's Recipes](https://www.indianhealthyrecipes.com/dal-makhani/) | 5.0 | 635 | legumes, vegetarian, gluten-free, dinner, indian, curry, slow-cooked |
| Easy overnight oats | [Natasha's Kitchen](https://natashaskitchen.com/easy-overnight-oats-recipe/) | 4.99 | 173 | vegetarian, breakfast, no-cook, quick |
| French fish pie | [RecipeTin Eats](https://www.recipetineats.com/french-fish-pie-recipe/) | 4.89 | 51 | fish, dinner, french, bake, oven, slow-cooked |
| Garlic herb baked cod | [Downshiftology](https://downshiftology.com/recipes/baked-cod/) | 4.97 | 245 | fish, dinner, oven, gluten-free, high-protein, quick |
| Grandma-style paprika chicken (Paprikahendl) | [gutekueche.at](https://www.gutekueche.at/paprikahendl-nach-omi-art-rezept-8685) | 4.52 | 2,686 | chicken, dinner, austrian, stew, gluten-free, slow-cooked |
| Greek sheet pan chicken | [Downshiftology](https://downshiftology.com/recipes/greek-sheet-pan-chicken/) | 4.96 | 854 | chicken, dinner, greek, sheet-pan, oven, gluten-free, high-protein |
| Homemade granola | [RecipeTin Eats](https://www.recipetineats.com/homemade-granola-muesli/) | 4.97 | 123 | vegetarian, breakfast, snack, oven, australian |
| Korean beef bowls | [Well Plated](https://www.wellplated.com/korean-beef-bowl/) | 4.87 | 236 | beef, dinner, lunch, bowl, rice, korean, dairy-free, quick |
| Lamb koftas with yoghurt dressing | [RecipeTin Eats](https://www.recipetineats.com/lamb-koftas-yoghurt-dressing-2/) | 4.99 | 198 | lamb, dinner, lunch, middle-eastern, wrap, meatballs, high-protein, quick |
| Lamb rogan josh | [RecipeTin Eats](https://www.recipetineats.com/rogan-josh/) | 4.97 | 263 | lamb, dinner, indian, curry, high-protein, slow-cooked |
| Lamb shepherd's pie | [Spend With Pennies](https://www.spendwithpennies.com/shepherds-pie/) | 4.98 | 179 | lamb, dinner, bake, oven, casserole |
| Lemon garlic salmon tray bake | [RecipeTin Eats](https://www.recipetineats.com/lemon-garlic-salmon-tray-bake-easy-healthy/) | 4.94 | 116 | fish, dinner, sheet-pan, gluten-free, high-protein, quick |
| Lentil and mushroom stew with mash | [Minimalist Baker](https://minimalistbaker.com/lentil-mushroom-stew-over-mashed-potatoes/) | 4.9 | 291 | legumes, vegan, gluten-free, dairy-free, dinner, stew, vegetarian |
| Lentil soup with kale | [Love and Lemons](https://www.loveandlemons.com/lentil-soup/) | 4.93 | 740 | legumes, vegan, vegetarian, lunch, soup, gluten-free, dairy-free, mediterranean |
| Lentil stew (Linseneintopf) | [gutekueche.at](https://www.gutekueche.at/linseneintopf-rezept-5204) | 4.49 | 8,572 | austrian, vegetarian, legumes, stew, lunch, dinner |
| Linzer torte (Linzer Torte) | [gutekueche.at](https://www.gutekueche.at/original-linzer-torte-rezept-1035) | 4.44 | 6,286 | vegetarian, snack, oven, bake, austrian |
| Mediterranean chickpea salad | [Love and Lemons](https://www.loveandlemons.com/chickpea-salad/) | 4.95 | 155 | legumes, vegan, gluten-free, lunch, salad, no-cook, mediterranean, vegetarian, quick |
| Moroccan spiced chickpea bowls | [Pinch of Yum](https://pinchofyum.com/freezer-meal-moroccan-spiced-chickpeas) | 4.8 | 102 | legumes, vegan, dairy-free, lunch, dinner, bowl, moroccan, vegetarian, quick |
| No-bake energy balls | [Well Plated](https://www.wellplated.com/energy-balls/) | 4.87 | 337 | vegetarian, snack, breakfast, no-cook, american, quick |
| Palak paneer | [Swasthi's Recipes](https://www.indianhealthyrecipes.com/palak-paneer-recipe-easy-paneer-recipes-step-by-step-pics/) | 4.99 | 1,545 | vegetarian, gluten-free, dinner, indian, curry |
| Paprika quark spread (Liptauer) | [ichkoche.at](https://www.ichkoche.at/liptauer-rezept-3810) | 4.74 | 1,457 | vegetarian, gluten-free, snack, lunch, no-cook, austrian, quick |
| Peanut glazed tempeh stir-fry | [Minimalist Baker](https://minimalistbaker.com/simple-vegetable-tempeh-stir-fry/) | 4.86 | 107 | vegan, dairy-free, gluten-free, lunch, dinner, bowl, chinese, vegetarian, quick |
| Pork and sauerkraut goulash (Szegediner Gulasch) | [gutekueche.at](https://www.gutekueche.at/szegediner-gulasch-rezept-6573) | 4.49 | 4,925 | pork, dinner, austrian, stew, gluten-free, dairy-free, slow-cooked |
| Prawn fried rice | [Natasha's Kitchen](https://natashaskitchen.com/shrimp-fried-rice-recipe/) | 4.89 | 274 | seafood, dinner, lunch, chinese, rice, dairy-free, one-pan, quick |
| Punjabi fish curry (fish masala) | [Tea for Turmeric](https://www.teaforturmeric.com/fish-curry-fish-masala/) | 4.78 | 40 | fish, dinner, curry, indian, gluten-free, dairy-free, high-protein |
| Qeema (Indian spiced beef mince) | [RecipeTin Eats](https://www.recipetineats.com/qeema-indian-curried-beef/) | 4.83 | 104 | beef, dinner, indian, one-pan, high-protein, gluten-free, quick |
| Quark bundt cake (Topfengugelhupf) | [gutekueche.at](https://www.gutekueche.at/gugelhupf-mit-topfen-rezept-21837) | 4.51 | 2,277 | vegetarian, snack, breakfast, oven, bake, austrian |
| Quark dumplings in buttered crumbs (Topfenknödel) | [gutekueche.at](https://www.gutekueche.at/topfenknoedel-rezept-8082) | 4.49 | 15,142 | vegetarian, snack, dinner, austrian |
| Rajma masala (kidney bean curry) | [Swasthi's Recipes](https://www.indianhealthyrecipes.com/rajma-recipe-rajma-masala/) | 4.99 | 660 | legumes, vegetarian, gluten-free, dinner, indian, curry |
| Roast pork with garlic and caraway (Schweinsbraten) | [gutekueche.at](https://www.gutekueche.at/schweinsbraten-rezept-29820) | 4.45 | 930 | pork, dinner, austrian, oven, gluten-free, dairy-free, slow-cooked |
| Roasted vegetable lasagne | [Love and Lemons](https://www.loveandlemons.com/vegetarian-lasagna/) | 4.91 | 288 | vegetarian, dinner, pasta, bake, oven, italian, slow-cooked |
| Salmon and potato fish cakes | [Christina's Cucina](https://www.christinascucina.com/easy-step-by-step-potato-and-salmon-fish-cakes/) | 4.8 | 289 | fish, lunch, dinner, british, quick |
| Salmon patties with lemon dill mayo | [Downshiftology](https://downshiftology.com/recipes/salmon-patties/) | 4.98 | 160 | fish, lunch, dinner, gluten-free, dairy-free, american |
| Savoury cabbage strudel (Krautstrudel) | [gutekueche.at](https://www.gutekueche.at/krautstrudel-rezept-4436) | 4.43 | 4,270 | austrian, pork, dinner, lunch, oven, bake |
| Seafood chowder | [RecipeTin Eats](https://www.recipetineats.com/seafood-chowder/) | 4.95 | 37 | seafood, lunch, dinner, soup |
| Slow cooker chicken cacciatore | [Well Plated](https://www.wellplated.com/slow-cooker-chicken-cacciatore/) | 4.72 | 280 | chicken, dinner, italian, slow-cooker, stew, gluten-free, high-protein, slow-cooked |
| Slow cooker chicken taco chilli | [Skinnytaste](https://www.skinnytaste.com/crock-pot-chicken-taco-chili/) | 4.9 | 245 | chicken, dinner, mexican, slow-cooker, dairy-free, high-protein, slow-cooked |
| Slow cooker lentil and vegetable soup | [Pinch of Yum](https://pinchofyum.com/detox-crockpot-lentil-soup) | 4.8 | 395 | legumes, vegan, gluten-free, dairy-free, dinner, soup, slow-cooker, vegetarian, slow-cooked |
| Slow cooker pea and ham soup | [RecipeTin Eats](https://www.recipetineats.com/pea-and-ham-soup/) | 4.97 | 152 | pork, lunch, soup, slow-cooker, australian, gluten-free, dairy-free, slow-cooked |
| Slow cooker pulled pork | [Downshiftology](https://downshiftology.com/recipes/slow-cooker-pulled-pork/) | 4.94 | 257 | pork, dinner, slow-cooker, gluten-free, dairy-free, high-protein, slow-cooked |
| Slow-cooked lamb shanks in red wine sauce | [RecipeTin Eats](https://www.recipetineats.com/slow-cooked-lamb-shanks-in-red-wine-sauce/) | 4.95 | 392 | lamb, dinner, oven, stew, dairy-free, slow-cooked |
| Slow-cooked shredded beef ragu | [RecipeTin Eats](https://www.recipetineats.com/slow-cooked-shredded-beef-ragu-pasta/) | 4.96 | 517 | beef, dinner, pasta, italian, slow-cooked |
| Smoky chipotle bean chilli | [Love and Lemons](https://www.loveandlemons.com/vegetarian-chili/) | 4.95 | 175 | legumes, vegan, gluten-free, dairy-free, dinner, mexican, one-pan, vegetarian |
| Spaghetti and meatballs | [Natasha's Kitchen](https://natashaskitchen.com/spaghetti-and-meatballs-recipe/) | 4.94 | 698 | beef, pork, dinner, meatballs, pasta, italian |
| Spinach and ricotta cannelloni | [RecipeTin Eats](https://www.recipetineats.com/spinach-ricotta-cannelloni/) | 4.96 | 188 | vegetarian, eggs, dinner, pasta, bake, oven, italian |
| Spinach dumplings (Spinatknödel) | [gutekueche.at](https://www.gutekueche.at/spinatknoedel-rezept-5086) | 4.53 | 11,215 | austrian, vegetarian, lunch, dinner |
| Stuffed cabbage rolls (Krautrouladen) | [gutekueche.at](https://www.gutekueche.at/krautrouladen-rezept-9166) | 4.43 | 4,862 | beef, pork, dinner, austrian, german, stew |
| Styrian pumpkin cream soup with pumpkin seed oil (Kürbiscremesuppe mit Kernöl) | [gutekueche.at](https://www.gutekueche.at/kuerbiscremesuppe-mit-kernoel-rezept-3570) | 4.36 | 752 | austrian, vegetarian, soup, lunch, dinner |
| Teriyaki salmon | [Natasha's Kitchen](https://natashaskitchen.com/teriyaki-salmon-recipe/) | 4.98 | 551 | fish, dinner, japanese, oven, dairy-free, high-protein |
| Thai fish cakes | [RecipeTin Eats](https://www.recipetineats.com/thai-fish-cakes/) | 4.87 | 89 | fish, lunch, dinner, thai, dairy-free, gluten-free, quick |
| Tofu fried rice with peanut sauce | [Minimalist Baker](https://minimalistbaker.com/easy-vegan-fried-rice/) | 4.82 | 439 | tofu, vegan, dairy-free, lunch, dinner, rice, chinese, oven, vegetarian |
| Tuna mornay pasta bake | [RecipeTin Eats](https://www.recipetineats.com/tuna-mornay-casserole-pasta-bake/) | 4.97 | 153 | fish, dinner, pasta, bake, oven, australian |
| Tyrolean bacon dumplings (Tiroler Speckknödel) | [ichkoche.at](https://www.ichkoche.at/original-tiroler-speckknoedel-rezept-220006) | 4.53 | 1,158 | austrian, pork, lunch, dinner |
| Vegetable patties with chive sauce (Gemüselaibchen) | [ichkoche.at](https://www.ichkoche.at/gemueselaibchen-mit-schnittlauchsauce-rezept-21546) | 4.5 | 1,198 | vegetarian, lunch, dinner, austrian |
| Veggie egg muffins | [Well Plated](https://www.wellplated.com/healthy-breakfast-egg-muffins/) | 4.86 | 176 | eggs, vegetarian, breakfast, snack, oven, gluten-free, high-protein |
| Viennese beef goulash (Rindsgulasch) | [gutekueche.at](https://www.gutekueche.at/rindsgulasch-rezept-4460) | 4.52 | 8,723 | beef, dinner, austrian, stew, dairy-free, slow-cooked |
| Viennese boiled beef (Tafelspitz) | [gutekueche.at](https://www.gutekueche.at/omas-tafelspitz-rezept-10659) | 4.49 | 3,220 | beef, dinner, austrian, soup, gluten-free, dairy-free, high-protein, slow-cooked |
| Viennese potato salad (Erdäpfelsalat) | [ichkoche.at](https://www.ichkoche.at/erdaepfelsalat-aus-dem-sacher-rezept-1546) | 4.73 | 418 | vegan, vegetarian, gluten-free, dairy-free, lunch, salad, austrian |
| Viennese potato soup (Wiener Erdäpfelsuppe) | [ichkoche.at](https://www.ichkoche.at/wiener-erdaepfelsuppe-rezept-3122) | 4.69 | 239 | austrian, pork, soup, lunch, dinner |
| Vietnamese caramelised pork bowls | [RecipeTin Eats](https://www.recipetineats.com/vietnamese-caramelised-pork-bowls/) | 4.92 | 591 | pork, dinner, lunch, vietnamese, rice, bowl, dairy-free, quick |
| Warm caraway cabbage salad (Krautsalat) | [gutekueche.at](https://www.gutekueche.at/krautsalat-rezept-22063) | 4.36 | 58 | vegan, vegetarian, gluten-free, dairy-free, lunch, salad, austrian |
| Yeast dumplings with plum jam (Germknödel) | [gutekueche.at](https://www.gutekueche.at/germknoedel-rezept-rezept-5015) | 4.59 | 6,320 | vegetarian, snack, dinner, austrian, slow-cooked |
| Zuppa Toscana (sausage, potato and kale soup) | [Natasha's Kitchen](https://natashaskitchen.com/zuppa-toscana-by-tanya/) | 4.98 | 2,136 | pork, dinner, lunch, soup, italian |

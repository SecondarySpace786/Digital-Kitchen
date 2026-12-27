import type { SpiceLevel } from "@prisma/client";

export const DEMO_ZONES = [
  "Main Hall",
  "Family Hall",
  "VIP Area",
  "Rooftop",
  "Outdoor Seating",
  "Private Dining",
] as const;

export const DEMO_KITCHEN_STATIONS = [
  { name: "Main Kitchen", code: "MAIN", color: "#d97706" },
  { name: "Grill & BBQ", code: "BBQ", color: "#dc2626" },
  { name: "Fast Food", code: "FAST", color: "#ea580c" },
  { name: "Pizza Oven", code: "PIZZA", color: "#ca8a04" },
  { name: "Bar & Beverages", code: "BAR", color: "#0284c7" },
  { name: "Desserts & Bakery", code: "SWEET", color: "#db2777" },
] as const;

export interface DemoDishSeed {
  category: string;
  name: string;
  price: number;
  spice: SpiceLevel;
  stationCode: string;
  prepMinutes: number;
  description: string;
  isFeatured?: boolean;
}

export const DEMO_MENU_CATEGORIES = [
  "Pakistani Cuisine",
  "BBQ",
  "Burgers",
  "Pizza",
  "Chinese",
  "Fast Food",
  "Breakfast",
  "Rice",
  "Pasta",
  "Sandwiches",
  "Desserts",
  "Ice Cream",
  "Cold Drinks",
  "Hot Beverages",
  "Special Deals",
] as const;

export const DEMO_DISH_SEEDS: DemoDishSeed[] = [
  // Pakistani Cuisine
  { category: "Pakistani Cuisine", name: "Chicken Karahi (Full)", price: 2150, spice: "HOT", stationCode: "MAIN", prepMinutes: 25, description: "Fresh wok-cooked chicken with tomatoes, ginger, and green chilies.", isFeatured: true },
  { category: "Pakistani Cuisine", name: "Chicken Karahi (Half)", price: 1200, spice: "HOT", stationCode: "MAIN", prepMinutes: 20, description: "Half portion signature lahore-style karahi." },
  { category: "Pakistani Cuisine", name: "Mutton Karahi (Half)", price: 2350, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 30, description: "Tender mutton simmered in pure desi ghee and black pepper.", isFeatured: true },
  { category: "Pakistani Cuisine", name: "Chicken Handi Boneless", price: 1650, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 22, description: "Creamy boneless chicken cooked in an earthen clay pot." },
  { category: "Pakistani Cuisine", name: "Beef Nihari", price: 1150, spice: "HOT", stationCode: "MAIN", prepMinutes: 15, description: "Slow-braised beef shank garnished with ginger and lemon." },
  { category: "Pakistani Cuisine", name: "Daal Makhani", price: 680, spice: "MILD", stationCode: "MAIN", prepMinutes: 12, description: "Slow-cooked black lentils finished with cream and butter." },
  { category: "Pakistani Cuisine", name: "Palak Paneer", price: 790, spice: "MILD", stationCode: "MAIN", prepMinutes: 15, description: "Cottage cheese cubes in spiced spinach gravy." },
  { category: "Pakistani Cuisine", name: "Roghni Naan", price: 90, spice: "NONE", stationCode: "MAIN", prepMinutes: 5, description: "Soft sesame-topped clay oven bread." },
  { category: "Pakistani Cuisine", name: "Garlic Naan", price: 120, spice: "NONE", stationCode: "MAIN", prepMinutes: 6, description: "Freshly baked naan brushed with garlic butter." },
  { category: "Pakistani Cuisine", name: "Tandoori Roti", price: 50, spice: "NONE", stationCode: "MAIN", prepMinutes: 4, description: "Whole wheat flatbread from the tandoor." },

  // BBQ
  { category: "BBQ", name: "Chicken Tikka (Leg)", price: 480, spice: "HOT", stationCode: "BBQ", prepMinutes: 18, description: "Charcoal-grilled chicken leg quarter marinated in yogurt spices." },
  { category: "BBQ", name: "Chicken Tikka (Chest)", price: 520, spice: "HOT", stationCode: "BBQ", prepMinutes: 18, description: "Smoky grilled chicken breast with mint chutney." },
  { category: "BBQ", name: "Malai Boti", price: 980, spice: "MILD", stationCode: "BBQ", prepMinutes: 20, description: "Melt-in-mouth creamy boneless chicken skewers.", isFeatured: true },
  { category: "BBQ", name: "Reshmi Seekh Kabab", price: 880, spice: "MEDIUM", stationCode: "BBQ", prepMinutes: 16, description: "Juicy minced chicken kababs spiced with green herbs." },
  { category: "BBQ", name: "Beef Seekh Kabab", price: 960, spice: "HOT", stationCode: "BBQ", prepMinutes: 18, description: "Traditional charcoal-grilled spiced beef kababs." },
  { category: "BBQ", name: "Beef Behari Boti", price: 1250, spice: "HOT", stationCode: "BBQ", prepMinutes: 22, description: "Smoky thin-cut beef strips marinated overnight." },
  { category: "BBQ", name: "Grilled Fish Tikka", price: 1450, spice: "MEDIUM", stationCode: "BBQ", prepMinutes: 20, description: "Flaky marinated river fish seared over hot coals." },
  { category: "BBQ", name: "BBQ Family Platter", price: 4250, spice: "MEDIUM", stationCode: "BBQ", prepMinutes: 32, description: "Assorted tikka, malai boti, seekh kababs, naan & chutney.", isFeatured: true },

  // Burgers
  { category: "Burgers", name: "Zinger Burger", price: 650, spice: "MEDIUM", stationCode: "FAST", prepMinutes: 12, description: "Crispy golden fried chicken thigh with signature mayo.", isFeatured: true },
  { category: "Burgers", name: "Double Zinger Burger", price: 920, spice: "HOT", stationCode: "FAST", prepMinutes: 14, description: "Two crispy fillets layered with melted cheddar." },
  { category: "Burgers", name: "Classic Beef Burger", price: 780, spice: "MILD", stationCode: "FAST", prepMinutes: 14, description: "Flame-grilled beef patty with caramelized onions." },
  { category: "Burgers", name: "Smash Double Beef", price: 1090, spice: "MILD", stationCode: "FAST", prepMinutes: 15, description: "Crispy-edged double smashed patties with house sauce." },
  { category: "Burgers", name: "Grilled Chicken Burger", price: 690, spice: "MILD", stationCode: "FAST", prepMinutes: 12, description: "Herb-grilled fillet with crisp lettuce and garlic aioli." },
  { category: "Burgers", name: "Jalapeno Cheese Burger", price: 850, spice: "HOT", stationCode: "FAST", prepMinutes: 14, description: "Loaded with pickled jalapenos and creamy cheese sauce." },
  { category: "Burgers", name: "Mushroom Swiss Burger", price: 980, spice: "NONE", stationCode: "FAST", prepMinutes: 15, description: "Sauteed mushrooms and melted swiss over beef patty." },

  // Pizza
  { category: "Pizza", name: "Chicken Fajita Pizza (M)", price: 1350, spice: "MEDIUM", stationCode: "PIZZA", prepMinutes: 18, description: "Grilled fajita chicken, bell peppers, onions & mozzarella." },
  { category: "Pizza", name: "Chicken Fajita Pizza (L)", price: 1850, spice: "MEDIUM", stationCode: "PIZZA", prepMinutes: 20, description: "Large hand-tossed fajita chicken pizza.", isFeatured: true },
  { category: "Pizza", name: "Chicken Tikka Pizza (L)", price: 1790, spice: "HOT", stationCode: "PIZZA", prepMinutes: 20, description: "Desi spiced tikka chunks with red onions & olives." },
  { category: "Pizza", name: "Crown Crust Pizza (L)", price: 2150, spice: "MEDIUM", stationCode: "PIZZA", prepMinutes: 22, description: "Stuffed kebab crown crust topped with creamy sauce." },
  { category: "Pizza", name: "Pepperoni Pizza (M)", price: 1490, spice: "MILD", stationCode: "PIZZA", prepMinutes: 18, description: "Crispy beef pepperoni layered on rich tomato sauce." },
  { category: "Pizza", name: "Malai Boti Pizza (L)", price: 2050, spice: "MILD", stationCode: "PIZZA", prepMinutes: 20, description: "Creamy malai boti chunks with sweet corn and cheese." },
  { category: "Pizza", name: "Margherita Classic (M)", price: 1150, spice: "NONE", stationCode: "PIZZA", prepMinutes: 15, description: "San Marzano tomato base, mozzarella, and fresh basil." },

  // Chinese
  { category: "Chinese", name: "Chicken Chow Mein", price: 950, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 15, description: "Stir-fried noodles with chicken and crunchy vegetables." },
  { category: "Chinese", name: "Chicken Manchurian", price: 1050, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 16, description: "Crispy chicken tossed in tangy sweet-and-spicy gravy." },
  { category: "Chinese", name: "Chicken Shashlik", price: 1120, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 18, description: "Skewered chicken cubes in tomato garlic glaze." },
  { category: "Chinese", name: "Kung Pao Chicken", price: 1190, spice: "HOT", stationCode: "MAIN", prepMinutes: 18, description: "Wok-tossed chicken with roasted peanuts and chili." },
  { category: "Chinese", name: "Egg Fried Rice", price: 620, spice: "NONE", stationCode: "MAIN", prepMinutes: 10, description: "Classic fragrant wok-tossed rice with egg and scallions." },
  { category: "Chinese", name: "Chicken Corn Soup", price: 480, spice: "NONE", stationCode: "MAIN", prepMinutes: 10, description: "Comforting sweet corn soup with shredded chicken." },
  { category: "Chinese", name: "Hot & Sour Soup", price: 520, spice: "HOT", stationCode: "MAIN", prepMinutes: 10, description: "Tangy spiced broth loaded with veggies and chicken." },

  // Fast Food
  { category: "Fast Food", name: "Loaded Fries", price: 650, spice: "MEDIUM", stationCode: "FAST", prepMinutes: 10, description: "Crispy fries smothered in cheese sauce, chicken & jalapenos.", isFeatured: true },
  { category: "Fast Food", name: "Masala Fries", price: 320, spice: "MEDIUM", stationCode: "FAST", prepMinutes: 8, description: "Golden fries dusted with tangy chaat masala." },
  { category: "Fast Food", name: "Crispy Chicken Wings (6 pcs)", price: 690, spice: "HOT", stationCode: "FAST", prepMinutes: 12, description: "Crunchy wings glazed in buffalo or BBQ sauce." },
  { category: "Fast Food", name: "Chicken Nuggets (9 pcs)", price: 590, spice: "NONE", stationCode: "FAST", prepMinutes: 10, description: "Tender breaded chicken nuggets served with dip." },
  { category: "Fast Food", name: "Chicken Shawarma Roll", price: 420, spice: "MEDIUM", stationCode: "FAST", prepMinutes: 8, description: "Pita wrapped with roasted chicken, pickles & garlic sauce." },
  { category: "Fast Food", name: "Zinger Paratha Roll", price: 490, spice: "HOT", stationCode: "FAST", prepMinutes: 10, description: "Flaky paratha stuffed with crispy zinger strips & mayo." },
  { category: "Fast Food", name: "Mozzarella Sticks", price: 580, spice: "NONE", stationCode: "FAST", prepMinutes: 9, description: "Golden breaded cheese sticks with marinara dip." },

  // Breakfast
  { category: "Breakfast", name: "Halwa Puri Platter", price: 590, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 12, description: "Two fluffy puris with channay, halwa, and aloo bhujia." },
  { category: "Breakfast", name: "Desi Omelette & Paratha", price: 420, spice: "MILD", stationCode: "MAIN", prepMinutes: 10, description: "Spiced onion-tomato omelette with crispy paratha." },
  { category: "Breakfast", name: "Classic Pancakes", price: 680, spice: "NONE", stationCode: "SWEET", prepMinutes: 12, description: "Fluffy buttermilk stack served with maple syrup." },
  { category: "Breakfast", name: "French Toast", price: 620, spice: "NONE", stationCode: "SWEET", prepMinutes: 10, description: "Cinnamon-vanilla brioche toast with butter and honey." },
  { category: "Breakfast", name: "Chana Masala Breakfast", price: 450, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 10, description: "Lahori spiced chickpeas served hot with naan." },

  // Rice
  { category: "Rice", name: "Chicken Biryani (Single)", price: 550, spice: "HOT", stationCode: "MAIN", prepMinutes: 8, description: "Fragrant saffron basmati layered with spiced chicken.", isFeatured: true },
  { category: "Rice", name: "Chicken Biryani (Double)", price: 950, spice: "HOT", stationCode: "MAIN", prepMinutes: 10, description: "Generous double serving of dum biryani with raita." },
  { category: "Rice", name: "Beef Pulao", price: 680, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 10, description: "Aromatic yakhni pulao cooked with tender beef." },
  { category: "Rice", name: "Mutton Biryani", price: 1180, spice: "HOT", stationCode: "MAIN", prepMinutes: 12, description: "Royal spiced mutton dum biryani served with salad." },
  { category: "Rice", name: "Chicken Tikka Biryani", price: 690, spice: "HOT", stationCode: "MAIN", prepMinutes: 12, description: "Biryani topped with smoky charcoal chicken tikka." },

  // Pasta
  { category: "Pasta", name: "Fettuccine Alfredo Pasta", price: 1150, spice: "NONE", stationCode: "MAIN", prepMinutes: 16, description: "Creamy parmesan alfredo with grilled chicken & herbs.", isFeatured: true },
  { category: "Pasta", name: "Penne Arrabbiata", price: 980, spice: "HOT", stationCode: "MAIN", prepMinutes: 15, description: "Spicy garlic tomato sauce tossed with penne & olives." },
  { category: "Pasta", name: "Baked Mac & Cheese", price: 1050, spice: "NONE", stationCode: "PIZZA", prepMinutes: 16, description: "Oven-baked cheddar macaroni topped with crispy crumbs." },
  { category: "Pasta", name: "Chicken Lasagna", price: 1290, spice: "MILD", stationCode: "PIZZA", prepMinutes: 20, description: "Layered sheets of pasta, spiced chicken, and mozzarella." },

  // Sandwiches
  { category: "Sandwiches", name: "Club Sandwich", price: 720, spice: "NONE", stationCode: "FAST", prepMinutes: 12, description: "Triple-decker chicken, egg, cheese, and fries." },
  { category: "Sandwiches", name: "Grilled Panini Chicken", price: 780, spice: "MILD", stationCode: "FAST", prepMinutes: 12, description: "Toasted ciabatta filled with pesto chicken & cheddar." },
  { category: "Sandwiches", name: "Philly Cheese Steak", price: 950, spice: "MILD", stationCode: "FAST", prepMinutes: 14, description: "Sliced seared beef, sauteed onions, and melted cheese." },
  { category: "Sandwiches", name: "Crispy Chicken Sub", price: 690, spice: "MEDIUM", stationCode: "FAST", prepMinutes: 10, description: "Toasted sub roll with crunchy chicken and ranch." },

  // Desserts
  { category: "Desserts", name: "Chocolate Lava Cake", price: 690, spice: "NONE", stationCode: "SWEET", prepMinutes: 12, description: "Warm molten chocolate cake served with vanilla scoop.", isFeatured: true },
  { category: "Desserts", name: "Gulab Jamun (4 pcs)", price: 380, spice: "NONE", stationCode: "SWEET", prepMinutes: 6, description: "Soft milk dumplings soaked in rose cardamom syrup." },
  { category: "Desserts", name: "Kheer Shahi", price: 420, spice: "NONE", stationCode: "SWEET", prepMinutes: 5, description: "Chilled rice pudding topped with pistachios & almonds." },
  { category: "Desserts", name: "New York Cheesecake", price: 750, spice: "NONE", stationCode: "SWEET", prepMinutes: 5, description: "Velvety baked cheesecake with berry compote." },
  { category: "Desserts", name: "Fudge Brownie", price: 480, spice: "NONE", stationCode: "SWEET", prepMinutes: 8, description: "Rich walnut chocolate brownie drizzled with fudge." },

  // Ice Cream
  { category: "Ice Cream", name: "Belgian Chocolate Scoop", price: 290, spice: "NONE", stationCode: "SWEET", prepMinutes: 3, description: "Rich dark chocolate artisan gelato scoop." },
  { category: "Ice Cream", name: "Vanilla Bean Scoop", price: 260, spice: "NONE", stationCode: "SWEET", prepMinutes: 3, description: "Classic creamy Madagascar vanilla ice cream." },
  { category: "Ice Cream", name: "Mango Delight Scoop", price: 280, spice: "NONE", stationCode: "SWEET", prepMinutes: 3, description: "Fresh seasonal Pakistani mango cream scoop." },
  { category: "Ice Cream", name: "Cookies & Cream Sundae", price: 590, spice: "NONE", stationCode: "SWEET", prepMinutes: 5, description: "Two scoops with crushed oreos and whipped cream." },
  { category: "Ice Cream", name: "Peshawari Kulfa", price: 420, spice: "NONE", stationCode: "SWEET", prepMinutes: 5, description: "Traditional falooda-style kulfa with rabri and nuts." },

  // Cold Drinks
  { category: "Cold Drinks", name: "Mint Margarita", price: 380, spice: "NONE", stationCode: "BAR", prepMinutes: 5, description: "Refreshing blended fresh mint, lemon & sparkling soda.", isFeatured: true },
  { category: "Cold Drinks", name: "Mango Shake", price: 450, spice: "NONE", stationCode: "BAR", prepMinutes: 5, description: "Thick seasonal mango milkshake." },
  { category: "Cold Drinks", name: "Oreo Milkshake", price: 490, spice: "NONE", stationCode: "BAR", prepMinutes: 6, description: "Creamy vanilla ice cream blended with oreo cookies." },
  { category: "Cold Drinks", name: "Strawberry Lemonade", price: 390, spice: "NONE", stationCode: "BAR", prepMinutes: 5, description: "Chilled sweet-tart strawberry citrus refresher." },
  { category: "Cold Drinks", name: "Fresh Lime Soda", price: 240, spice: "NONE", stationCode: "BAR", prepMinutes: 4, description: "Sparkling limeade served sweet or salted." },
  { category: "Cold Drinks", name: "Peach Iced Tea", price: 350, spice: "NONE", stationCode: "BAR", prepMinutes: 4, description: "Brewed black tea infused with chilled peach." },
  { category: "Cold Drinks", name: "Soft Drink Can", price: 150, spice: "NONE", stationCode: "BAR", prepMinutes: 2, description: "Chilled assorted carbonated beverage." },
  { category: "Cold Drinks", name: "Mineral Water (Large)", price: 120, spice: "NONE", stationCode: "BAR", prepMinutes: 1, description: "Purified bottled drinking water." },

  // Hot Beverages
  { category: "Hot Beverages", name: "Doodh Patti Chai", price: 180, spice: "NONE", stationCode: "BAR", prepMinutes: 6, description: "Traditional slow-simmered strong milk tea." },
  { category: "Hot Beverages", name: "Karak Masala Chai", price: 210, spice: "NONE", stationCode: "BAR", prepMinutes: 6, description: "Spiced cardamom milk tea." },
  { category: "Hot Beverages", name: "Kashmiri Chai", price: 280, spice: "NONE", stationCode: "BAR", prepMinutes: 8, description: "Pink tea topped with crushed pistachios and almonds." },
  { category: "Hot Beverages", name: "Cappuccino", price: 450, spice: "NONE", stationCode: "BAR", prepMinutes: 5, description: "Rich espresso topped with velvety steamed milk foam." },
  { category: "Hot Beverages", name: "Cafe Latte", price: 480, spice: "NONE", stationCode: "BAR", prepMinutes: 5, description: "Smooth double espresso with steamed milk." },
  { category: "Hot Beverages", name: "Hot Chocolate", price: 520, spice: "NONE", stationCode: "BAR", prepMinutes: 6, description: "Decadent melted cocoa topped with marshmallows." },

  // Special Deals
  { category: "Special Deals", name: "Student Zinger Meal", price: 890, spice: "MEDIUM", stationCode: "FAST", prepMinutes: 12, description: "Zinger burger, regular fries, and chilled soft drink." },
  { category: "Special Deals", name: "Office Lunch Box", price: 780, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 12, description: "Chicken biryani, raita, seekh kabab, and drink." },
  { category: "Special Deals", name: "Couple BBQ Night", price: 1990, spice: "MEDIUM", stationCode: "BBQ", prepMinutes: 22, description: "Malai boti, seekh kabab, 2 naan, and 2 mint margaritas." },
  { category: "Special Deals", name: "Friends Pizza Feast", price: 2850, spice: "MEDIUM", stationCode: "PIZZA", prepMinutes: 24, description: "Large pizza, 6 wings, loaded fries & 1.5L drink." },
  { category: "Special Deals", name: "Family Karahi Deal", price: 3450, spice: "HOT", stationCode: "MAIN", prepMinutes: 28, description: "Full chicken karahi, 4 roghni naan, salad, raita & drink." },
  { category: "Special Deals", name: "Weekend Brunch Box", price: 1350, spice: "MILD", stationCode: "MAIN", prepMinutes: 15, description: "Halwa puri platter for two with doodh patti chai." },
  { category: "Special Deals", name: "Midnight Craving Deal", price: 1590, spice: "HOT", stationCode: "FAST", prepMinutes: 15, description: "2 zinger burgers, loaded fries & 2 soft drinks." },
  { category: "Special Deals", name: "Chinese Combo For 2", price: 2150, spice: "MEDIUM", stationCode: "MAIN", prepMinutes: 18, description: "Chow mein, manchurian, egg fried rice & 2 soups." },
  { category: "Special Deals", name: "Sweet Tooth Box", price: 1250, spice: "NONE", stationCode: "SWEET", prepMinutes: 10, description: "Lava cake, brownie, and 2 artisan ice cream scoops." },
  { category: "Special Deals", name: "Pasta Lovers Duo", price: 2290, spice: "MILD", stationCode: "MAIN", prepMinutes: 18, description: "Alfredo pasta, arrabbiata pasta, garlic bread & 2 drinks." },
  { category: "Special Deals", name: "Chai & Snacks Platter", price: 990, spice: "MEDIUM", stationCode: "FAST", prepMinutes: 12, description: "2 masala chai, masala fries, and 6 crispy wings." },
  { category: "Special Deals", name: "Royal Dum Platter", price: 1850, spice: "HOT", stationCode: "MAIN", prepMinutes: 16, description: "Mutton biryani, tikka piece, raita & 2 fresh limes." },
];

export const FIRST_NAMES = [
  "Ahmed", "Bilal", "Usman", "Hamza", "Zain", "Hassan", "Hussain", "Saad",
  "Faisal", "Kamran", "Salman", "Omar", "Ali", "Tariq", "Imran", "Nabeel",
  "Ayesha", "Fatima", "Zainab", "Sana", "Hira", "Marium", "Sadia", "Amna",
  "Maham", "Nadia", "Kiran", "Iqra", "Areeba", "Mehwish", "Danish", "Farhan",
] as const;

export const LAST_NAMES = [
  "Khan", "Ahmed", "Malik", "Sheikh", "Chaudhry", "Raza", "Siddiqui", "Qureshi",
  "Butt", "Rana", "Mirza", "Shah", "Javed", "Iqbal", "Nawaz", "Baig",
] as const;

export const DEMO_ADDRESSES = [
  "House 14-B, Model Town, Gujrat",
  "Street 7, Shadman Colony, Gujrat",
  "Block C, Gulberg III, Lahore",
  "Sector F-10/2, Islamabad",
  "Flat 4, Clifton Block 5, Karachi",
  "Main Boulevard, Johar Town, Lahore",
  "Defence Phase 4, Sector CC, Lahore",
  "Satellite Town, Block D, Rawalpindi",
] as const;

export const DEMO_REVIEWS = {
  positive: [
    "Amazing taste and fast service! Chicken Karahi was fresh and perfectly spiced.",
    "Bohat hi zabardast khana tha, especially Malai Boti aur Mint Margarita!",
    "Clean ambiance, friendly waiters, and QR ordering made everything effortless.",
    "کھانا بہت لذیذ تھا اور سروس بھی بہترین تھی۔ دوبارہ ضرور آئیں گے!",
    "Best Zinger Burger in town. Loaded fries were still crispy on delivery.",
    "Rooftop seating atmosphere is lovely for family dinners. 10/10 recommended.",
    "Food quality consistently top-notch. Love the loyalty points rewards.",
    "Delivery time par pahanch gayi aur khana bilkul garam tha.",
  ],
  neutral: [
    "Food was good overall, though waiting time was slightly longer during dinner rush.",
    "Taste acha tha lekin Friday night ko thora rush ki wajah sy wait karna para.",
    "Good portions for the price. Parking can be busy on weekends.",
  ],
  negative: [
    "Order arrived 20 minutes late and fries were slightly cold. Hope they improve.",
    "Khana theek tha magar service thori slow thi, waiter ko 2 dafa bulana para.",
    "Expected better spice balance in the Biryani today. Please keep consistency.",
  ],
} as const;

export const DEMO_INVENTORY_CATEGORIES = [
  "Meat & Poultry",
  "Dairy & Cheese",
  "Vegetables & Herbs",
  "Grains & Flour",
  "Spices & Sauces",
  "Beverages & Syrups",
  "Bakery & Desserts",
  "Packaging & Disposables",
] as const;

export const DEMO_STORAGE_LOCATIONS = [
  "Main Cold Room",
  "Dry Store",
  "Freezer A",
  "Bar Prep Fridge",
  "Bakery Shelf",
  "Packaging Room",
] as const;

export const DEMO_SUPPLIERS = [
  "Punjab Fresh Poultry",
  "Lahore Dairy Farms",
  "Al-Kareem Spice Traders",
  "Chenab Basmati Mills",
  "Metro Wholesale Grocers",
  "Pak Agro Vegetables",
  "SweetBake Supplies",
  "Crystal Pack Solutions",
  "Indus Beverages Dist.",
  "Karachi Seafood Co.",
  "Golden Oil Refineries",
  "Prime Beef Suppliers",
  "GreenLeaf Produce",
  "Royal Bakery Needs",
  "SmartPack Packaging",
] as const;

export const DEMO_INGREDIENTS = [
  { name: "Chicken Boneless", category: "Meat & Poultry", unit: "kg", cost: 920 },
  { name: "Chicken Whole", category: "Meat & Poultry", unit: "kg", cost: 580 },
  { name: "Beef Mince", category: "Meat & Poultry", unit: "kg", cost: 1150 },
  { name: "Beef Shank", category: "Meat & Poultry", unit: "kg", cost: 1280 },
  { name: "Mutton Fresh", category: "Meat & Poultry", unit: "kg", cost: 2150 },
  { name: "Fish Fillet", category: "Meat & Poultry", unit: "kg", cost: 1450 },
  { name: "Mozzarella Cheese", category: "Dairy & Cheese", unit: "kg", cost: 1650 },
  { name: "Cheddar Cheese", category: "Dairy & Cheese", unit: "kg", cost: 1750 },
  { name: "Fresh Milk", category: "Dairy & Cheese", unit: "L", cost: 220 },
  { name: "Cooking Cream", category: "Dairy & Cheese", unit: "L", cost: 880 },
  { name: "Butter Unsalted", category: "Dairy & Cheese", unit: "kg", cost: 1850 },
  { name: "Yogurt Plain", category: "Dairy & Cheese", unit: "kg", cost: 260 },
  { name: "Tomatoes", category: "Vegetables & Herbs", unit: "kg", cost: 160 },
  { name: "Onions", category: "Vegetables & Herbs", unit: "kg", cost: 140 },
  { name: "Potatoes", category: "Vegetables & Herbs", unit: "kg", cost: 110 },
  { name: "Fresh Ginger", category: "Vegetables & Herbs", unit: "kg", cost: 520 },
  { name: "Fresh Garlic", category: "Vegetables & Herbs", unit: "kg", cost: 480 },
  { name: "Green Chilies", category: "Vegetables & Herbs", unit: "kg", cost: 280 },
  { name: "Fresh Mint", category: "Vegetables & Herbs", unit: "kg", cost: 180 },
  { name: "Bell Peppers", category: "Vegetables & Herbs", unit: "kg", cost: 340 },
  { name: "Basmati Rice", category: "Grains & Flour", unit: "kg", cost: 390 },
  { name: "All-Purpose Flour", category: "Grains & Flour", unit: "kg", cost: 165 },
  { name: "Whole Wheat Flour", category: "Grains & Flour", unit: "kg", cost: 145 },
  { name: "Cooking Oil", category: "Grains & Flour", unit: "L", cost: 540 },
  { name: "Desi Ghee", category: "Grains & Flour", unit: "kg", cost: 2200 },
  { name: "Penne Pasta", category: "Grains & Flour", unit: "kg", cost: 460 },
  { name: "Fettuccine Pasta", category: "Grains & Flour", unit: "kg", cost: 510 },
  { name: "Red Chili Powder", category: "Spices & Sauces", unit: "kg", cost: 920 },
  { name: "Black Pepper", category: "Spices & Sauces", unit: "kg", cost: 2450 },
  { name: "Garam Masala", category: "Spices & Sauces", unit: "kg", cost: 1850 },
  { name: "Salt Iodized", category: "Spices & Sauces", unit: "kg", cost: 70 },
  { name: "Mayonnaise", category: "Spices & Sauces", unit: "kg", cost: 680 },
  { name: "Tomato Ketchup", category: "Spices & Sauces", unit: "kg", cost: 490 },
  { name: "Soy Sauce", category: "Spices & Sauces", unit: "L", cost: 420 },
  { name: "White Sugar", category: "Beverages & Syrups", unit: "kg", cost: 155 },
  { name: "Tea Leaves", category: "Beverages & Syrups", unit: "kg", cost: 1650 },
  { name: "Coffee Beans", category: "Beverages & Syrups", unit: "kg", cost: 3800 },
  { name: "Mango Pulp", category: "Beverages & Syrups", unit: "L", cost: 580 },
  { name: "Chocolate Compound", category: "Bakery & Desserts", unit: "kg", cost: 1950 },
  { name: "Burger Buns", category: "Bakery & Desserts", unit: "pcs", cost: 45 },
  { name: "Pizza Box Large", category: "Packaging & Disposables", unit: "pcs", cost: 65 },
  { name: "Takeaway Container", category: "Packaging & Disposables", unit: "pcs", cost: 35 },
  { name: "Paper Bags", category: "Packaging & Disposables", unit: "pcs", cost: 22 },
  { name: "Cold Drink Cups", category: "Packaging & Disposables", unit: "pcs", cost: 18 },
] as const;

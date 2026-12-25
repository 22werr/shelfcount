// The example shop. In a real installation an admin edits this list in the app, under Settings > Products.
const PRODUCTS_BY_CATEGORY = [
  { id: "dairy", name: "Dairy", products: ["Whole milk 1 L", "Natural yogurt 400 g", "Butter 200 g", "Eggs 10 pack"] },
  { id: "drinks", name: "Drinks", products: ["Still water 2 L", "Orange juice 1 L", "Cola 1.5 L", "Ground coffee 250 g"] },
  { id: "bakery", name: "Bakery", products: ["White bread 500 g", "Croissant", "Wholegrain rolls 4 pack"] },
  { id: "fruit-veg", name: "Fruit & veg", products: ["Bananas 1 kg", "Apples 1 kg", "Tomatoes 500 g", "Potatoes 2 kg"] },
  { id: "household", name: "Household", products: ["Dish soap 500 ml", "Paper towels 2 rolls", "Laundry detergent 2 L", "Bin bags 35 L"] }
];

const slug = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export const DEFAULT_CATALOG = {
  categories: PRODUCTS_BY_CATEGORY.map(({ id, name }, index) => ({ id, name, color: index + 1 })),
  products: PRODUCTS_BY_CATEGORY.flatMap(({ id, products }) => products.map((name) => ({ id: slug(name), name, category: id })))
};

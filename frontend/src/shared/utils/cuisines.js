// The order of the food category tabs on the customer Home page (the order the team asked for).
// Categories staff add later that are not in this list go after these, A–Z.
const TAB_ORDER = [
  'Chicken', 'Pizza', 'Burgers', 'Cakes', 'Milk tea', 'Coffee', 'Filipino', 'Fried chicken', 'Shawarma', 'Fries', 'Takoyaki',
  'Ramen', 'Donut', 'Sushi', 'Sisig', 'Ice cream', 'Korean snacks', 'Silog', 'Lomi',
].map((name) => name.toLowerCase())

// Sorts a list of categories ({ cuisine_name, ... }) in the tab order; upper/lower case doesn't matter.
export function sortCuisines(list) {
  const rank = (c) => {
    const i = TAB_ORDER.indexOf(c.cuisine_name.trim().toLowerCase())
    return i === -1 ? TAB_ORDER.length : i
  }
  return [...list].sort((a, b) => rank(a) - rank(b) || a.cuisine_name.localeCompare(b.cuisine_name))
}

// The first Home tab: every restaurant, whatever its categories.
export const ALL_CUISINES = 'All'

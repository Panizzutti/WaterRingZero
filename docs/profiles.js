const key = 'WaterRingZero.toys7'
export function savedToys() {
  try {
    const list = JSON.parse(localStorage.getItem(key))
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}
export function saveToy(name, config) {
  const list = savedToys()
  if (!name) throw Error('Enter a name first.')
  if (list.some((x) => x.name === name)) throw Error('That name is taken. Choose a new name.')
  list.push({ name, config })
  localStorage.setItem(key, JSON.stringify(list))
}
export function listToys(select) {
  select.length = 1
  const toys = savedToys()
  toys.forEach(({ name }, i) => select.add(new Option(name, String(i))))
  select.selectedIndex = 0
  return toys
}

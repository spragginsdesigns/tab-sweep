// A group ID identifies the selected open group across title changes.
export async function renameGroup(api, target, title) {
  const current = await api.get(target.id);
  if (current.title !== target.title || current.shared !== target.shared) {
    throw new Error("This group changed while you were editing. Review it and try again.");
  }
  await api.update(target.id, {title});
  const saved = await api.get(target.id);
  if (saved.title !== title) {
    throw new Error("Chrome returned a different name. Review the group and try again.");
  }
  return saved;
}

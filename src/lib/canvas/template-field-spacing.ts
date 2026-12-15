/** Automatic gaps have their own identity so they never become part of an answer. */
export const fieldSpacePrefix = "@literal:space:";

export function needsFieldSpace(left: string, right: string) {
  return !!left && !!right && !/[\s([{“‘]$/u.test(left) && !/^[\s,.;:!?%…)\]}”’]/u.test(right);
}

import type { ExpenseCategory } from "@/core";

/** 지출 항목 이름 */
export const EXPENSE_LABEL: Record<ExpenseCategory, string> = {
  amenity: "객실용품",
  utility: "전기·가스·수도",
  laundry: "세탁·린넨",
  food: "조식 식자재",
  repair: "수리·설비",
  tax: "세금·공과금",
  etc: "기타",
};

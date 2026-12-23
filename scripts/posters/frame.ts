import { SHAPES, type Shape } from "../../lib/card-shape";

export const COLUMN = 320;
export const DENSITY = 2;
const GAP = 12;
const ROW = (COLUMN - GAP) / 2;

const across = (cells: number, cell: number) =>
	cells * cell + (cells - 1) * GAP;

export const cardSize = (shape: Shape) => ({
	width: across(SHAPES[shape].columns, COLUMN),
	height: across(SHAPES[shape].rows, ROW),
});

import { buildCourse } from "./course";
import { physics } from "./physics";
import { statistics } from "./statistics";

export const courses = { statistics: buildCourse(statistics), physics: buildCourse(physics) };

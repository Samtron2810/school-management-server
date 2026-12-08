import { body } from "express-validator";

export const setStudentPublishStateValidator = [
  body("isPublished")
    .isBoolean()
    .withMessage("isPublished must be true or false"),
];

export const setStudentCommentValidator = [
  body("comment")
    .isString()
    .withMessage("comment must be text")
    .isLength({ max: 500 })
    .withMessage("A comment cannot be longer than 500 characters"),
];

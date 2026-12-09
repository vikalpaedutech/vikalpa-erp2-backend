import { Router } from "express";
import { createExamType, getExamTypes, updateExamType, deleteExamType } from "../../controllers/academic-management/examType.controllers.js";
import { verifyJWT } from "../../middlewares/auth.middlewares.js";

const router = Router();
router.use(verifyJWT);
router.route("/").get(getExamTypes).post(createExamType);
router.route("/:examTypeId").patch(updateExamType).delete(deleteExamType);
export default router;

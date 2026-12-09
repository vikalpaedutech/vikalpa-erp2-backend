import "dotenv/config";
import mongoose from "mongoose";

const run = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing from backend environment");
  }

  await mongoose.connect(process.env.MONGO_URI);
  const collection = mongoose.connection.collection("userattendanceaccesses");

  // Remove the former designation/user compound index. It treats all role-wise
  // rows as duplicates because designationId and userId are null in those rows.
  try {
    await collection.dropIndex("accessType_1_accessMode_1_designationId_1_userId_1");
    console.log("Dropped legacy attendance-access index.");
  } catch (error) {
    if (error.codeName !== "IndexNotFound" && error.code !== 27) throw error;
    console.log("Legacy attendance-access index was not present.");
  }

  await collection.createIndex(
    { accessType: 1, accessMode: 1, roleId: 1 },
    { unique: true, partialFilterExpression: { accessMode: "Role Wise" } }
  );
  await collection.createIndex(
    { accessType: 1, accessMode: 1, userId: 1 },
    { unique: true, partialFilterExpression: { accessMode: "User Wise" } }
  );
  await collection.createIndex(
    { accessType: 1, accessMode: 1, designationId: 1 },
    { unique: true, partialFilterExpression: { accessMode: "Designation Wise" } }
  );

  console.log("Attendance access indexes migrated successfully.");
};

run()
  .catch((error) => {
    console.error("Attendance access index migration failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });

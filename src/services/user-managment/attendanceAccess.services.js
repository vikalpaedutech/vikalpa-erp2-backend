import { UserRole } from "../../models/user-management/userRole.models.js";
import { UserRegionAccess } from "../../models/user-management/userRegionAccess.models.js";
import { UserAttendance } from "../../models/user-management/userAttendance.models.js";
import { UserDesignation } from "../../models/user-management/userDesignation.models.js";
import { UserAttendanceAccess } from "../../models/user-management/userAttendanceAccess.models.js";

import { Block } from "../../models/region-management/block.models.js";
import { Center } from "../../models/region-management/center.models.js";

// ============================================================
// GET ALLOWED ATTENDANCE TARGET DESIGNATIONS
// ============================================================

export const getAllowedAttendanceTargetDesignations = async (viewerId, accessType = "User Attendance") => {
  const [viewerMappings, userRules] = await Promise.all([
    UserDesignation.find({ userId: viewerId, isActive: true }).select("designationId").lean(),
    UserAttendanceAccess.find({ accessType, accessMode: "User Wise", userId: viewerId }).select("allowedDesignationIds").lean(),
  ]);
  const viewerDesignationIds = viewerMappings.map((item) => String(item.designationId));
  const designationRules = viewerDesignationIds.length
    ? await UserAttendanceAccess.find({ accessType, accessMode: "Designation Wise", designationId: { $in: viewerDesignationIds } }).select("allowedDesignationIds").lean()
    : [];
  const effectiveRules = userRules.length ? userRules : designationRules;
  return [...new Set(effectiveRules.flatMap((rule) => (rule.allowedDesignationIds || []).map(String)))];
};

// GET VIEWER REGION ACCESS
// ============================================================

export const getViewerRegionAccess = async (
  viewerId
) => {
  const viewerRegionAccess =
    await UserRegionAccess.find({
      userId: viewerId,
    }).lean();




  return viewerRegionAccess;
};

// ============================================================
// BUILD VIEWER REGION HIERARCHY
// ============================================================

const buildViewerRegionHierarchy = async (
  viewerRegionAccess
) => {

  const hasGlobalAccess =
    viewerRegionAccess.some(
      (access) =>
        access.scope === "global"
    );


  // ----------------------------------------------------------
  // GLOBAL ACCESS
  // ----------------------------------------------------------

  if (hasGlobalAccess) {

    return {
      hasGlobalAccess: true,

      districtIds: new Set(),

      blockIds: new Set(),

      centerIds: new Set(),
    };
  }

  // ----------------------------------------------------------
  // INITIAL SETS
  // ----------------------------------------------------------

  const districtIds = new Set();

  const blockIds = new Set();

  const centerIds = new Set();

  // ----------------------------------------------------------
  // DIRECT VIEWER ACCESS
  // ----------------------------------------------------------

  for (
    const access of viewerRegionAccess
  ) {


    if (
      access.scope === "district" &&
      access.districtId
    ) {
      districtIds.add(
        String(
          access.districtId
        )
      );
    }

    if (
      access.scope === "block" &&
      access.blockId
    ) {
      blockIds.add(
        String(
          access.blockId
        )
      );
    }

    if (
      access.scope === "center" &&
      access.centerId
    ) {
      centerIds.add(
        String(
          access.centerId
        )
      );
    }
  }




  // ==========================================================
  // DISTRICT → BLOCK
  // ==========================================================

  if (
    districtIds.size > 0
  ) {
    const districtBlocks =
      await Block.find({
        districtId: {
          $in: [
            ...districtIds,
          ],
        },
      })
        .select(
          "_id districtId blockId blockName"
        )
        .lean();



    for (
      const block of districtBlocks
    ) {
      blockIds.add(
        String(
          block._id
        )
      );
    }
  }

  // ==========================================================
  // DISTRICT / BLOCK → CENTER
  // ==========================================================

  const centerConditions = [];

  if (
    districtIds.size > 0
  ) {
    centerConditions.push({
      districtId: {
        $in: [
          ...districtIds,
        ],
      },
    });
  }

  if (
    blockIds.size > 0
  ) {
    centerConditions.push({
      blockId: {
        $in: [
          ...blockIds,
        ],
      },
    });
  }

  if (
    centerConditions.length > 0
  ) {
    const hierarchyCenters =
      await Center.find({
        $or: centerConditions,
      })
        .select(
          "_id districtId blockId centerCode centerName"
        )
        .lean();



    for (
      const center of hierarchyCenters
    ) {
      centerIds.add(
        String(
          center._id
        )
      );
    }
  }

  const result = {
    hasGlobalAccess: false,

    districtIds,

    blockIds,

    centerIds,
  };



  return result;
};

// ============================================================
// GET OBJECT ID STRING
// ============================================================

const getIdString = (value) => {
  if (!value) {
    return null;
  }

  // ----------------------------------------------------------
  // POPULATED OBJECT
  // Example:
  // {
  //   _id: ObjectId(...)
  //   districtName: "Ambala"
  // }
  // ----------------------------------------------------------

  if (
    typeof value === "object" &&
    value._id
  ) {
    return String(
      value._id
    );
  }

  // ----------------------------------------------------------
  // NORMAL OBJECT ID
  // ----------------------------------------------------------

  return String(
    value
  );
};

// ============================================================
// CHECK TARGET REGION ACCESS
// ============================================================

const isTargetRegionAccessible = (
  targetRegionAccess,
  viewerRegionHierarchy
) => {


  // ----------------------------------------------------------
  // TARGET IDS
  // ----------------------------------------------------------

  const targetDistrictId =
    getIdString(
      targetRegionAccess.districtId
    );

  const targetBlockId =
    getIdString(
      targetRegionAccess.blockId
    );

  const targetCenterId =
    getIdString(
      targetRegionAccess.centerId
    );




  // ----------------------------------------------------------
  // VIEWER HIERARCHY
  // ----------------------------------------------------------




  // ==========================================================
  // GLOBAL VIEWER
  // ==========================================================

  if (
    viewerRegionHierarchy.hasGlobalAccess
  ) {

    return true;
  }

  // ==========================================================
  // TARGET GLOBAL
  // ==========================================================

  if (
    targetRegionAccess.scope ===
    "global"
  ) {

    return false;
  }

  // ==========================================================
  // TARGET DISTRICT
  // ==========================================================

  if (
    targetRegionAccess.scope ===
    "district"
  ) {
    const districtMatch =
      targetDistrictId &&
      viewerRegionHierarchy.districtIds.has(
        targetDistrictId
      );



    return Boolean(
      districtMatch
    );
  }

  // ==========================================================
  // TARGET BLOCK
  // ==========================================================

  if (
    targetRegionAccess.scope ===
    "block"
  ) {
    const blockMatch =
      targetBlockId &&
      viewerRegionHierarchy.blockIds.has(
        targetBlockId
      );

    const districtMatch =
      targetDistrictId &&
      viewerRegionHierarchy.districtIds.has(
        targetDistrictId
      );



    const result =
      Boolean(
        blockMatch ||
        districtMatch
      );


    return result;
  }

  // ==========================================================
  // TARGET CENTER
  // ==========================================================

  if (
    targetRegionAccess.scope ===
    "center"
  ) {
    const centerMatch =
      targetCenterId &&
      viewerRegionHierarchy.centerIds.has(
        targetCenterId
      );

    const blockMatch =
      targetBlockId &&
      viewerRegionHierarchy.blockIds.has(
        targetBlockId
      );

    const districtMatch =
      targetDistrictId &&
      viewerRegionHierarchy.districtIds.has(
        targetDistrictId
      );




    const result =
      Boolean(
        centerMatch ||
        blockMatch ||
        districtMatch
      );


    return result;
  }

  // ==========================================================
  // UNKNOWN SCOPE
  // ==========================================================


  return false;
};

// ============================================================
// GET ACCESSIBLE ATTENDANCE USERS
// ============================================================

export const getAccessibleAttendanceUsers = async ({ viewerId }) => {
  const allowedDesignationIds = await getAllowedAttendanceTargetDesignations(viewerId, "User Attendance");
  if (!allowedDesignationIds.length) return [];

  const viewerRegionAccess = await getViewerRegionAccess(viewerId);
  if (!viewerRegionAccess.length) return [];
  const viewerRegionHierarchy = await buildViewerRegionHierarchy(viewerRegionAccess);

  const targetUserDesignations = await UserDesignation.find({
    designationId: { $in: allowedDesignationIds }, isActive: true,
  }).select("userId designationId").lean();
  const targetUserIds = [...new Set(targetUserDesignations.map((item) => String(item.userId)))];
  if (!targetUserIds.length) return [];

  const [targetRegionAccess, targetUserRoles] = await Promise.all([
    UserRegionAccess.find({ userId: { $in: targetUserIds } })
      .populate({ path: "userId", select: "userId name email isActive" })
      .populate({ path: "districtId", select: "districtId districtName" })
      .populate({ path: "blockId", select: "blockId blockName districtId", populate: { path: "districtId", select: "districtId districtName" } })
      .populate({ path: "centerId", select: "centerCode centerName districtId blockId", populate: [
        { path: "districtId", select: "districtId districtName" },
        { path: "blockId", select: "blockId blockName districtId", populate: { path: "districtId", select: "districtId districtName" } },
      ] }).lean(),
    UserRole.find({ userId: { $in: targetUserIds }, isActive: true })
      .populate({ path: "roleId", select: "roleName roleCode isActive" }).lean(),
  ]);

  const roleByUser = new Map();
  for (const mapping of targetUserRoles) {
    const mappedUserId = String(mapping.userId?._id || mapping.userId || "");
    if (mapping.roleId?.isActive && mappedUserId && !roleByUser.has(mappedUserId)) roleByUser.set(mappedUserId, mapping.roleId);
  }

  const usersMap = new Map();
  for (const regionAccess of targetRegionAccess) {
    const user = regionAccess.userId;
    if (!user || !user.isActive || !isTargetRegionAccessible(regionAccess, viewerRegionHierarchy)) continue;
    const userId = String(user._id);
    if (usersMap.has(userId)) continue;
    const role = roleByUser.get(userId);
    const district = regionAccess.districtId || regionAccess.blockId?.districtId || regionAccess.centerId?.districtId || null;
    const block = regionAccess.blockId || regionAccess.centerId?.blockId || null;
    usersMap.set(userId, {
      userId: user._id, employeeId: user.userId, name: user.name, email: user.email,
      role: role ? { _id: role._id, roleName: role.roleName, roleCode: role.roleCode } : null,
      regionAccess: { scope: regionAccess.scope, district, block, center: regionAccess.centerId },
    });
  }
  return [...usersMap.values()];
};

// GET ACCESS BASED ATTENDANCE
// ============================================================

export const getAccessBasedAttendance = async ({
  viewerId,
  fromDate,
  toDate,
  attendanceType,
  status,
  attendanceSource,
}) => {



  // ==========================================================
  // GET ACCESSIBLE USERS
  // ==========================================================

  const accessibleUsers =
    await getAccessibleAttendanceUsers({
      viewerId,
    });


  if (
    !accessibleUsers.length
  ) {


    return {
      users: [],
      attendance: [],
    };
  }

  // ==========================================================
  // USER IDS
  // ==========================================================

  const userIds =
    accessibleUsers.map(
      (user) =>
        user.userId
    );


  // ==========================================================
  // BUILD ATTENDANCE FILTER
  // ==========================================================

  const filter = {
    userId: {
      $in: userIds,
    },
  };

  // ==========================================================
  // DATE FILTER
  // ==========================================================

  if (
    fromDate ||
    toDate
  ) {
    const dateFilter = {};

    if (fromDate) {
      const startDate =
        new Date(
          `${fromDate}T00:00:00.000Z`
        );

      if (
        isNaN(
          startDate.getTime()
        )
      ) {
        const error =
          new Error(
            "Invalid fromDate."
          );

        error.statusCode = 400;

        throw error;
      }

      dateFilter.$gte =
        startDate;
    }

    if (toDate) {
      const endDate =
        new Date(
          `${toDate}T23:59:59.999Z`
        );

      if (
        isNaN(
          endDate.getTime()
        )
      ) {
        const error =
          new Error(
            "Invalid toDate."
          );

        error.statusCode = 400;

        throw error;
      }

      dateFilter.$lte =
        endDate;
    }

    filter.date =
      dateFilter;
  }

  // ==========================================================
  // ATTENDANCE TYPE
  // ==========================================================

  if (
    attendanceType
  ) {
    filter.attendanceType =
      attendanceType;
  }

  // ==========================================================
  // STATUS
  // ==========================================================

  if (status) {
    filter.status =
      status;
  }

  // ==========================================================
  // ATTENDANCE SOURCE
  // ==========================================================

  if (
    attendanceSource
  ) {
    filter.attendanceSource =
      attendanceSource;
  }



  // ==========================================================
  // FETCH ATTENDANCE
  // ==========================================================

  const attendance =
    await UserAttendance.find(
      filter
    )
      .populate({
        path: "userId",
        select:
          "userId name email",
      })
      .populate({
        path: "markedBy",
        select:
          "name email",
      })
      .sort({
        date: -1,
        createdAt: -1,
      })
      .lean();





  return {
    users:
      accessibleUsers,

    attendance,
  };
};
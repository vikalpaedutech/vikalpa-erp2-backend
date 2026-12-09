import { UserRole } from "../../models/user-management/userRole.models.js";
import { UserRegionAccess } from "../../models/user-management/userRegionAccess.models.js";
import { UserAttendance } from "../../models/user-management/userAttendance.models.js";
import { UserAttendanceAccess } from "../../models/user-management/userAttendanceAccess.models.js";

import { Block } from "../../models/region-management/block.models.js";
import { Center } from "../../models/region-management/center.models.js";

// ============================================================
// GET ALLOWED ATTENDANCE TARGET DESIGNATIONS
// ============================================================

export const getAllowedAttendanceTargetRoles = async (viewerId, accessType = "User Attendance") => {
  const [viewerMappings, userRules] = await Promise.all([
    UserRole.find({ userId: viewerId, isActive: true }).select("roleId").lean(),
    UserAttendanceAccess.find({ accessType, accessMode: "User Wise", userId: viewerId }).select("allowedRoleIds").lean(),
  ]);
  const viewerRoleIds = viewerMappings.map((item) => String(item.roleId));
  const roleRules = viewerRoleIds.length
    ? await UserAttendanceAccess.find({ accessType, accessMode: "Role Wise", roleId: { $in: viewerRoleIds } }).select("allowedRoleIds").lean()
    : [];
  const effectiveRules = userRules.length ? userRules : roleRules;
  return [...new Set(effectiveRules.flatMap((rule) => (rule.allowedRoleIds || []).map(String)))];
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
  // Prefer Attendance Management rules when configured for the viewer's active role;
  // otherwise retain the separate User Attendance configuration.
  const viewerRoleMappings = await UserRole.find({
    userId: viewerId,
    isActive: true,
  }).select("roleId").lean();
  const viewerRoleIds = viewerRoleMappings.map((item) => item.roleId);

  const [managementUserRule, managementRoleRule] = await Promise.all([
    UserAttendanceAccess.exists({
      accessType: "Attendance Management",
      accessMode: "User Wise",
      userId: viewerId,
    }),
    viewerRoleIds.length
      ? UserAttendanceAccess.exists({
          accessType: "Attendance Management",
          accessMode: "Role Wise",
          roleId: { $in: viewerRoleIds },
        })
      : Promise.resolve(false),
  ]);

  const configuredAccessType =
    managementUserRule || managementRoleRule
      ? "Attendance Management"
      : "User Attendance";

  const allowedRoleIds = await getAllowedAttendanceTargetRoles(viewerId, configuredAccessType);
  if (!allowedRoleIds.length) return [];

  const viewerRegionAccess = await getViewerRegionAccess(viewerId);
  if (!viewerRegionAccess.length) return [];
  const viewerRegionHierarchy = await buildViewerRegionHierarchy(viewerRegionAccess);

  const targetUserRoles = await UserRole.find({
    roleId: { $in: allowedRoleIds },
    isActive: true,
  }).select("userId roleId").populate({ path: "roleId", select: "roleName roleCode isActive" }).lean();
  const targetUserIds = [...new Set(targetUserRoles
    .filter((mapping) => mapping.roleId?.isActive)
    .map((mapping) => String(mapping.userId)))];
  if (!targetUserIds.length) return [];

  const roleByUser = new Map();
  for (const mapping of targetUserRoles) {
    const mappedUserId = String(mapping.userId?._id || mapping.userId || "");
    if (mapping.roleId?.isActive && mappedUserId && !roleByUser.has(mappedUserId)) {
      roleByUser.set(mappedUserId, mapping.roleId);
    }
  }

  const targetRegionAccess = await UserRegionAccess.find({ userId: { $in: targetUserIds } })
    .populate({ path: "userId", select: "userId name email contact isActive" })
    .populate({ path: "districtId", select: "districtId districtName" })
    .populate({ path: "blockId", select: "blockId blockName districtId", populate: { path: "districtId", select: "districtId districtName" } })
    .populate({ path: "centerId", select: "centerCode centerName districtId blockId", populate: [
      { path: "districtId", select: "districtId districtName" },
      { path: "blockId", select: "blockId blockName districtId", populate: { path: "districtId", select: "districtId districtName" } },
    ] }).lean();

  const usersMap = new Map();
  for (const regionAccess of targetRegionAccess) {
    const user = regionAccess.userId;
    if (!user || !user.isActive || !isTargetRegionAccessible(regionAccess, viewerRegionHierarchy)) continue;

    const userId = String(user._id);
    const role = roleByUser.get(userId);
    const district = regionAccess.districtId || regionAccess.blockId?.districtId || regionAccess.centerId?.districtId || null;
    const block = regionAccess.blockId || regionAccess.centerId?.blockId || null;
    const normalizedRegionAccess = {
      scope: regionAccess.scope,
      district,
      block,
      center: regionAccess.centerId || null,
    };

    if (!usersMap.has(userId)) {
      usersMap.set(userId, {
        userId: user._id,
        employeeId: user.userId,
        name: user.name,
        email: user.email,
        contact: user.contact || "",
        role: role ? { _id: role._id, roleName: role.roleName, roleCode: role.roleCode } : null,
        // Keep the legacy first-scope field for existing UI consumers and
        // expose all accessible scopes for complete export reporting.
        regionAccess: normalizedRegionAccess,
        regionAccesses: [normalizedRegionAccess],
      });
    } else {
      const existing = usersMap.get(userId);
      const scopeKey = `${normalizedRegionAccess.scope}:${getIdString(district)}:${getIdString(block)}:${getIdString(regionAccess.centerId)}`;
      const alreadyAdded = existing.regionAccesses.some((item) =>
        `${item.scope}:${getIdString(item.district)}:${getIdString(item.block)}:${getIdString(item.center)}` === scopeKey
      );
      if (!alreadyAdded) existing.regionAccesses.push(normalizedRegionAccess);
    }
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

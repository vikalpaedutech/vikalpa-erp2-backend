# Attendance access role-based migration

The attendance access configuration is now role-based (`Role Wise`). Before saving multiple role-wise rows on an existing database, run this one-time index migration from the backend directory:

```bash
node src/scripts/migrate-attendance-access-role-indexes.js
```

It uses the existing `MONGO_URI` environment variable. It only replaces the old unique index; it does not delete attendance data or existing access configuration documents. Legacy `Designation Wise` documents remain stored for reference but are no longer used by the updated role-based permission resolver.

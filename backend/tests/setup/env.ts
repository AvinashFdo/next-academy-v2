// Runs first in every test file, before any app module is imported (so utils/prisma reads the
// test DATABASE_URL). The guard throws if anything about the environment is unsafe.
import { prepareTestEnvironment } from './guard';
import { installNetworkGuard } from './network';

const db = prepareTestEnvironment();
installNetworkGuard([db.host]);

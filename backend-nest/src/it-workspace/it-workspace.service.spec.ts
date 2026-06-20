import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ItWorkspaceService } from './it-workspace.service';
import { DATABASE_POOL } from '../database/database.module';
import { Pool } from 'pg';

const TEST_USER = { id: 'usr_test', name: 'Test User', email: 'test@test.com', role: 'intern' as const };

const qaCheck = (overrides: Record<string, string> = {}) => ({
  testTitle: 'Test check',
  expectedResult: 'Should work',
  actualResult: 'Works',
  tester: 'Test User',
  ...overrides,
});

let pool: Pool;
let service: ItWorkspaceService;

beforeAll(async () => {
  pool = new Pool({
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 5432),
    user: process.env.DB_USER ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'postgres',
    database: process.env.DB_NAME ?? 'spoton_challenge',
  });

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      ItWorkspaceService,
      { provide: DATABASE_POOL, useValue: pool },
    ],
  }).compile();

  service = module.get(ItWorkspaceService);
});

afterAll(async () => {
  await pool.query('DELETE FROM release_work_items');
  await pool.query('DELETE FROM qa_checks');
  await pool.query('DELETE FROM work_items');
  await pool.query('DELETE FROM releases');
  await pool.end();
});

beforeEach(async () => {
  await pool.query('DELETE FROM release_work_items');
  await pool.query('DELETE FROM qa_checks');
  await pool.query('DELETE FROM work_items');
  await pool.query('DELETE FROM releases');
});

describe('Work Item CRUD', () => {
  it('creates and retrieves a work item', async () => {
    const item = await service.createWorkItem(
      { title: 'Test item', type: 'feature', priority: 'medium' },
      TEST_USER,
    );
    expect(item.id).toBeDefined();
    expect(item.title).toBe('Test item');
    expect(item.status).toBe('backlog');

    const fetched = await service.getWorkItem(item.id);
    expect(fetched.title).toBe('Test item');
  });

  it('throws NotFoundException for non-existent item', async () => {
    await expect(service.getWorkItem(999999)).rejects.toThrow(NotFoundException);
  });

  it('deletes a work item', async () => {
    const item = await service.createWorkItem({ title: 'To delete', type: 'bug', priority: 'low' }, TEST_USER);
    await service.deleteWorkItem(item.id);
    await expect(service.getWorkItem(item.id)).rejects.toThrow(NotFoundException);
  });
});

describe('Workflow Transitions', () => {
  it('follows the happy path', async () => {
    const item = await service.createWorkItem({ title: 'Happy path', type: 'feature', priority: 'medium' }, TEST_USER);

    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');

    await service.createQaCheck(item.id, qaCheck({ status: 'passed' }));
    const result = await service.transitionWorkItem(item.id, 'ready_for_release');
    expect(result.status).toBe('ready_for_release');
  });

  it('rejects invalid transition: backlog -> released', async () => {
    const item = await service.createWorkItem({ title: 'Invalid', type: 'bug', priority: 'high' }, TEST_USER);
    await expect(service.transitionWorkItem(item.id, 'released')).rejects.toThrow(BadRequestException);
  });

  it('rejects invalid transition: backlog -> in_progress (skip planned)', async () => {
    const item = await service.createWorkItem({ title: 'Skip', type: 'feature', priority: 'medium' }, TEST_USER);
    await expect(service.transitionWorkItem(item.id, 'in_progress')).rejects.toThrow(BadRequestException);
  });

  it('allows backward: qa -> in_progress', async () => {
    const item = await service.createWorkItem({ title: 'Backward', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    const result = await service.transitionWorkItem(item.id, 'in_progress');
    expect(result.status).toBe('in_progress');
  });

  it('allows backward: ready_for_release -> qa', async () => {
    const item = await service.createWorkItem({ title: 'Back to QA', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await service.createQaCheck(item.id, qaCheck({ status: 'passed' }));
    await service.transitionWorkItem(item.id, 'ready_for_release');
    const result = await service.transitionWorkItem(item.id, 'qa');
    expect(result.status).toBe('qa');
  });
});

describe('QA Gating', () => {
  it('blocks ready_for_release with no QA checks', async () => {
    const item = await service.createWorkItem({ title: 'No QA', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await expect(service.transitionWorkItem(item.id, 'ready_for_release')).rejects.toThrow('no QA checks exist');
  });

  it('blocks ready_for_release with failed checks', async () => {
    const item = await service.createWorkItem({ title: 'Failed QA', type: 'bug', priority: 'high' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await service.createQaCheck(item.id, qaCheck({ status: 'failed' }));
    await expect(service.transitionWorkItem(item.id, 'ready_for_release')).rejects.toThrow('not all QA checks have passed');
  });

  it('blocks ready_for_release with pending checks', async () => {
    const item = await service.createWorkItem({ title: 'Pending QA', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await service.createQaCheck(item.id, qaCheck({ status: 'pending' }));
    await expect(service.transitionWorkItem(item.id, 'ready_for_release')).rejects.toThrow('not all QA checks have passed');
  });

  it('allows ready_for_release when all checks passed', async () => {
    const item = await service.createWorkItem({ title: 'All passed', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await service.createQaCheck(item.id, qaCheck({ testTitle: 'A', status: 'passed' }));
    await service.createQaCheck(item.id, qaCheck({ testTitle: 'B', status: 'passed' }));
    const result = await service.transitionWorkItem(item.id, 'ready_for_release');
    expect(result.status).toBe('ready_for_release');
  });
});

describe('Release Deployment', () => {
  it('deploys a release and cascades status', async () => {
    const item = await service.createWorkItem({ title: 'Ship it', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await service.createQaCheck(item.id, qaCheck({ status: 'passed' }));
    await service.transitionWorkItem(item.id, 'ready_for_release');

    const release = await service.createRelease({ version: 'v1.0.0' });
    await service.linkWorkItems(release.id, [item.id]);
    const deployed = await service.updateRelease(release.id, { deploymentStatus: 'deployed' });

    expect(deployed.deploymentStatus).toBe('deployed');
    const updatedItem = await service.getWorkItem(item.id);
    expect(updatedItem.status).toBe('released');
  });

  it('blocks linking non-ready items', async () => {
    const item = await service.createWorkItem({ title: 'Not ready', type: 'bug', priority: 'low' }, TEST_USER);
    const release = await service.createRelease({ version: 'v2.0.0' });
    await expect(service.linkWorkItems(release.id, [item.id])).rejects.toThrow('not ready_for_release');
  });

  it('blocks deploying an already deployed release', async () => {
    const item = await service.createWorkItem({ title: 'Deployed', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await service.createQaCheck(item.id, qaCheck({ status: 'passed' }));
    await service.transitionWorkItem(item.id, 'ready_for_release');

    const release = await service.createRelease({ version: 'v3.0.0' });
    await service.linkWorkItems(release.id, [item.id]);
    await service.updateRelease(release.id, { deploymentStatus: 'deployed' });
    await expect(service.updateRelease(release.id, { deploymentStatus: 'deployed' })).rejects.toThrow('Cannot modify a deployed release');
  });

  it('blocks deploying an empty release', async () => {
    const release = await service.createRelease({ version: 'v4.0.0' });
    await expect(service.updateRelease(release.id, { deploymentStatus: 'deployed' })).rejects.toThrow('no linked work items');
  });

  it('blocks editing a deployed release', async () => {
    const item = await service.createWorkItem({ title: 'For deploy lock', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await service.createQaCheck(item.id, qaCheck({ status: 'passed' }));
    await service.transitionWorkItem(item.id, 'ready_for_release');

    const release = await service.createRelease({ version: 'v5.0.0' });
    await service.linkWorkItems(release.id, [item.id]);
    await service.updateRelease(release.id, { deploymentStatus: 'deployed' });
    await expect(service.updateRelease(release.id, { version: 'hacked' })).rejects.toThrow('Cannot modify a deployed release');
  });
});

describe('Released Item Locking', () => {
  async function createReleasedItem() {
    const item = await service.createWorkItem({ title: 'Locked item', type: 'feature', priority: 'medium' }, TEST_USER);
    await service.transitionWorkItem(item.id, 'planned');
    await service.transitionWorkItem(item.id, 'in_progress');
    await service.transitionWorkItem(item.id, 'qa');
    await service.createQaCheck(item.id, qaCheck({ status: 'passed' }));
    await service.transitionWorkItem(item.id, 'ready_for_release');
    const release = await service.createRelease({ version: `v-lock-${Date.now()}` });
    await service.linkWorkItems(release.id, [item.id]);
    await service.updateRelease(release.id, { deploymentStatus: 'deployed' });
    return item;
  }

  it('blocks editing a released work item', async () => {
    const item = await createReleasedItem();
    await expect(service.updateWorkItem(item.id, { title: 'changed' })).rejects.toThrow('Cannot edit a released work item');
  });

  it('blocks deleting a released work item', async () => {
    const item = await createReleasedItem();
    await expect(service.deleteWorkItem(item.id)).rejects.toThrow('Cannot delete a released work item');
  });

  it('blocks adding QA checks to a released work item', async () => {
    const item = await createReleasedItem();
    await expect(service.createQaCheck(item.id, qaCheck())).rejects.toThrow('Cannot add QA checks to a released work item');
  });

  it('blocks updating QA checks on a released work item', async () => {
    const item = await createReleasedItem();
    const checks = await service.listQaChecks(item.id);
    await expect(service.updateQaCheck(item.id, checks[0].id, { status: 'failed' })).rejects.toThrow('Cannot modify QA checks on a released work item');
  });

  it('blocks deleting QA checks on a released work item', async () => {
    const item = await createReleasedItem();
    const checks = await service.listQaChecks(item.id);
    await expect(service.deleteQaCheck(item.id, checks[0].id)).rejects.toThrow('Cannot delete QA checks on a released work item');
  });
});

describe('Input Validation', () => {
  it('rejects whitespace-only title on create', async () => {
    await expect(service.createWorkItem({ title: '   ', type: 'feature', priority: 'medium' }, TEST_USER)).rejects.toThrow('Title cannot be empty');
  });

  it('rejects whitespace-only title on update', async () => {
    const item = await service.createWorkItem({ title: 'Valid', type: 'bug', priority: 'low' }, TEST_USER);
    await expect(service.updateWorkItem(item.id, { title: '   ' })).rejects.toThrow('Title cannot be empty');
  });

  it('rejects whitespace-only QA test title', async () => {
    const item = await service.createWorkItem({ title: 'For QA', type: 'feature', priority: 'medium' }, TEST_USER);
    await expect(service.createQaCheck(item.id, qaCheck({ testTitle: '   ' }))).rejects.toThrow('Test title cannot be empty');
  });

  it('rejects whitespace-only QA expected result', async () => {
    const item = await service.createWorkItem({ title: 'For QA', type: 'feature', priority: 'medium' }, TEST_USER);
    await expect(service.createQaCheck(item.id, qaCheck({ expectedResult: '   ' }))).rejects.toThrow('Expected result cannot be empty');
  });

  it('rejects whitespace-only QA actual result', async () => {
    const item = await service.createWorkItem({ title: 'For QA', type: 'feature', priority: 'medium' }, TEST_USER);
    await expect(service.createQaCheck(item.id, qaCheck({ actualResult: '   ' }))).rejects.toThrow('Actual result cannot be empty');
  });

  it('rejects whitespace-only QA tester', async () => {
    const item = await service.createWorkItem({ title: 'For QA', type: 'feature', priority: 'medium' }, TEST_USER);
    await expect(service.createQaCheck(item.id, qaCheck({ tester: '   ' }))).rejects.toThrow('Tester cannot be empty');
  });

  it('rejects whitespace-only release version', async () => {
    await expect(service.createRelease({ version: '   ' })).rejects.toThrow('Version cannot be empty');
  });

  it('rejects invalid status filter', async () => {
    await expect(service.listWorkItems({ status: 'banana' })).rejects.toThrow('Invalid status filter');
  });

  it('rejects invalid priority filter', async () => {
    await expect(service.listWorkItems({ priority: 'extreme' })).rejects.toThrow('Invalid priority filter');
  });

  it('rejects past due date on create', async () => {
    await expect(service.createWorkItem(
      { title: 'Past due', type: 'feature', priority: 'medium', dueDate: '2020-01-01' },
      TEST_USER,
    )).rejects.toThrow('Due date cannot be in the past');
  });

  it('rejects past due date on update', async () => {
    const item = await service.createWorkItem({ title: 'Update past', type: 'bug', priority: 'low' }, TEST_USER);
    await expect(service.updateWorkItem(item.id, { dueDate: '2020-06-15' })).rejects.toThrow('Due date cannot be in the past');
  });

  it('rejects past release date on create', async () => {
    await expect(service.createRelease({ version: 'v-past', releaseDate: '2020-01-01' })).rejects.toThrow('Release date cannot be in the past');
  });
});

import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards,
} from '@nestjs/common';
import {
  ArrayNotEmpty, IsArray, IsDateString, IsIn, IsInt, IsNotEmpty, IsOptional, IsString,
} from 'class-validator';
import { Type } from 'class-transformer';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import type { RequestUser } from '../common/request-user';
import { ItWorkspaceService } from './it-workspace.service';
import { ScoreService } from '../score/score.service';

// --- Work Item DTOs ---

class CreateWorkItemDto {
  @IsString() @IsNotEmpty()
  title!: string;

  @IsString() @IsOptional()
  description?: string;

  @IsIn(['feature', 'bug', 'improvement', 'maintenance'])
  type!: string;

  @IsIn(['low', 'medium', 'high', 'urgent'])
  @IsOptional()
  priority?: string;

  @IsString() @IsOptional()
  assignee?: string;

  @IsDateString() @IsOptional()
  dueDate?: string;
}

class UpdateWorkItemDto {
  @IsString() @IsNotEmpty() @IsOptional()
  title?: string;

  @IsString() @IsOptional()
  description?: string;

  @IsIn(['feature', 'bug', 'improvement', 'maintenance'])
  @IsOptional()
  type?: string;

  @IsIn(['low', 'medium', 'high', 'urgent'])
  @IsOptional()
  priority?: string;

  @IsString() @IsOptional()
  assignee?: string;

  @IsDateString() @IsOptional()
  dueDate?: string;
}

class TransitionDto {
  @IsIn(['backlog', 'planned', 'in_progress', 'qa', 'ready_for_release'])
  status!: string;
}

// --- QA Check DTOs ---

class CreateQaCheckDto {
  @IsString() @IsNotEmpty()
  testTitle!: string;

  @IsString() @IsNotEmpty()
  expectedResult!: string;

  @IsString() @IsNotEmpty()
  actualResult!: string;

  @IsIn(['pending', 'passed', 'failed'])
  @IsOptional()
  status?: string;

  @IsString() @IsNotEmpty()
  tester!: string;

  @IsString() @IsOptional()
  notes?: string;
}

class UpdateQaCheckDto {
  @IsString() @IsNotEmpty() @IsOptional()
  testTitle?: string;

  @IsString() @IsNotEmpty() @IsOptional()
  expectedResult?: string;

  @IsString() @IsNotEmpty() @IsOptional()
  actualResult?: string;

  @IsIn(['pending', 'passed', 'failed'])
  @IsOptional()
  status?: string;

  @IsString() @IsNotEmpty() @IsOptional()
  tester?: string;

  @IsString() @IsOptional()
  notes?: string;
}

// --- Release DTOs ---

class CreateReleaseDto {
  @IsString() @IsNotEmpty()
  version!: string;

  @IsDateString() @IsOptional()
  releaseDate?: string;

  @IsString() @IsOptional()
  summary?: string;
}

class UpdateReleaseDto {
  @IsString() @IsNotEmpty() @IsOptional()
  version?: string;

  @IsDateString() @IsOptional()
  releaseDate?: string;

  @IsString() @IsOptional()
  summary?: string;

  @IsIn(['draft', 'scheduled', 'deployed', 'rolled_back'])
  @IsOptional()
  deploymentStatus?: string;
}

class LinkWorkItemsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsInt({ each: true })
  @Type(() => Number)
  workItemIds!: number[];
}

// --- Controller ---

@UseGuards(JwtAuthGuard)
@Controller('it-workspace')
export class ItWorkspaceController {
  constructor(
    private readonly workspace: ItWorkspaceService,
    private readonly score: ScoreService,
  ) {}

  private async tryAward(user: RequestUser, action: string, entityId: string, points: number) {
    try {
      await this.score.award(user, action, entityId, points);
    } catch {
      // score award is best-effort — don't crash the main operation
    }
  }

  // Summary
  @Get('summary')
  async summary() {
    return this.workspace.summary();
  }

  // Work Items
  @Get('work-items')
  async listWorkItems(
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('assignee') assignee?: string,
    @Query('search') search?: string,
    @Query('myWork') myWork?: string,
    @CurrentUser() user?: RequestUser,
  ) {
    return this.workspace.listWorkItems({ status, priority, assignee, search, myWork, user });
  }

  @Post('work-items')
  async createWorkItem(@Body() body: CreateWorkItemDto, @CurrentUser() user: RequestUser) {
    const item = await this.workspace.createWorkItem(
      { ...body, priority: body.priority ?? 'medium' },
      user,
    );
    await this.tryAward(user, 'create_work_item', String(item.id), 1);
    return item;
  }

  @Get('work-items/:id')
  async getWorkItem(@Param('id', ParseIntPipe) id: number) {
    return this.workspace.getWorkItem(id);
  }

  @Patch('work-items/:id')
  async updateWorkItem(@Param('id', ParseIntPipe) id: number, @Body() body: UpdateWorkItemDto) {
    return this.workspace.updateWorkItem(id, body);
  }

  @Patch('work-items/:id/status')
  async transitionWorkItem(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: TransitionDto,
    @CurrentUser() user: RequestUser,
  ) {
    const item = await this.workspace.transitionWorkItem(id, body.status);
    const scoreMap: Record<string, number> = {
      qa: 1,
      ready_for_release: 2,
    };
    const points = scoreMap[body.status];
    if (points) {
      await this.tryAward(user, `move_to_${body.status}`, String(id), points);
    }
    return item;
  }

  @Delete('work-items/:id')
  async deleteWorkItem(@Param('id', ParseIntPipe) id: number) {
    return this.workspace.deleteWorkItem(id);
  }

  // QA Checks
  @Get('work-items/:id/qa-checks')
  async listQaChecks(@Param('id', ParseIntPipe) id: number) {
    return this.workspace.listQaChecks(id);
  }

  @Post('work-items/:id/qa-checks')
  async createQaCheck(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: CreateQaCheckDto,
    @CurrentUser() user: RequestUser,
  ) {
    const check = await this.workspace.createQaCheck(id, body);
    if (check.status === 'passed') {
      await this.tryAward(user, 'complete_qa_check', String(check.id), 1);
    }
    return check;
  }

  @Patch('work-items/:workItemId/qa-checks/:checkId')
  async updateQaCheck(
    @Param('workItemId', ParseIntPipe) workItemId: number,
    @Param('checkId', ParseIntPipe) checkId: number,
    @Body() body: UpdateQaCheckDto,
    @CurrentUser() user: RequestUser,
  ) {
    const check = await this.workspace.updateQaCheck(workItemId, checkId, body);
    if (body.status === 'passed') {
      await this.tryAward(user, 'complete_qa_check', String(checkId), 1);
    }
    return check;
  }

  @Delete('work-items/:workItemId/qa-checks/:checkId')
  async deleteQaCheck(
    @Param('workItemId', ParseIntPipe) workItemId: number,
    @Param('checkId', ParseIntPipe) checkId: number,
  ) {
    return this.workspace.deleteQaCheck(workItemId, checkId);
  }

  // Releases
  @Get('releases')
  async listReleases() {
    return this.workspace.listReleases();
  }

  @Post('releases')
  async createRelease(@Body() body: CreateReleaseDto) {
    return this.workspace.createRelease(body);
  }

  @Get('releases/:id')
  async getRelease(@Param('id', ParseIntPipe) id: number) {
    return this.workspace.getRelease(id);
  }

  @Patch('releases/:id')
  async updateRelease(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateReleaseDto,
    @CurrentUser() user: RequestUser,
  ) {
    const release = await this.workspace.updateRelease(id, body);
    if (body.deploymentStatus === 'deployed') {
      await this.tryAward(user, 'deploy_release', String(id), 3);
    }
    return release;
  }

  @Post('releases/:id/link')
  async linkWorkItems(@Param('id', ParseIntPipe) id: number, @Body() body: LinkWorkItemsDto) {
    return this.workspace.linkWorkItems(id, body.workItemIds);
  }

  @Delete('releases/:releaseId/work-items/:workItemId')
  async unlinkWorkItem(
    @Param('releaseId', ParseIntPipe) releaseId: number,
    @Param('workItemId', ParseIntPipe) workItemId: number,
  ) {
    return this.workspace.unlinkWorkItem(releaseId, workItemId);
  }

  @Delete('releases/:id')
  async deleteRelease(@Param('id', ParseIntPipe) id: number) {
    return this.workspace.deleteRelease(id);
  }
}

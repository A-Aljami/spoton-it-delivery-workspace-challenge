import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { IsInt, IsNotEmpty, IsString, Max, Min } from 'class-validator';
import { JwtAuthGuard } from '../common/jwt-auth.guard';
import { CurrentUser } from '../common/current-user.decorator';
import type { RequestUser } from '../common/request-user';
import { ScoreService } from './score.service';

class AwardScoreDto {
  @IsString()
  @IsNotEmpty()
  action!: string;

  @IsString()
  @IsNotEmpty()
  entityId!: string;

  @IsInt()
  @Min(1)
  @Max(20)
  points!: number;
}

@UseGuards(JwtAuthGuard)
@Controller('score')
export class ScoreController {
  constructor(private readonly score: ScoreService) {}

  @Get('me')
  async me(@CurrentUser() user: RequestUser) {
    return this.score.summaryFor(user);
  }

  @Post('events')
  async award(@CurrentUser() user: RequestUser, @Body() body: AwardScoreDto) {
    return this.score.award(user, body.action, body.entityId, body.points);
  }
}

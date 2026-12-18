import {
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class MegaMenuActivityDto {
  @IsString()
  id: string;

  @IsString()
  label: string;

  @IsString()
  href: string;

  @IsNumber()
  order: number;

  @IsBoolean()
  isActive: boolean;

  @IsOptional()
  @IsString()
  programId?: string | null;
}

export class MegaMenuSectionItemDto {
  @IsString()
  label: string;

  @IsOptional()
  @IsString()
  href?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  solutionId?: string | null;
}

export class MegaMenuSolutionSectionDto {
  @IsString()
  title: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MegaMenuSectionItemDto)
  items: MegaMenuSectionItemDto[];
}

export class MegaMenuSolutionCtaDto {
  @IsString()
  label: string;

  @IsString()
  href: string;
}

export class MegaMenuSolutionDto {
  @IsString()
  id: string;

  @IsString()
  name: string;

  @IsString()
  slug: string;

  @IsNumber()
  order: number;

  @IsBoolean()
  isActive: boolean;

  @IsOptional()
  @IsString()
  solutionId?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MegaMenuSolutionSectionDto)
  sections?: MegaMenuSolutionSectionDto[];

  @ValidateNested()
  @Type(() => MegaMenuSolutionCtaDto)
  cta: MegaMenuSolutionCtaDto;
}

export class UpdateMegaMenuActivitiesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MegaMenuActivityDto)
  activities: MegaMenuActivityDto[];
}

export class UpdateMegaMenuSolutionsDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MegaMenuSolutionDto)
  solutions: MegaMenuSolutionDto[];

  @IsOptional()
  @IsString()
  defaultSolutionId?: string | null;
}

export class UpdateMegaMenuDetailsDto {
  @IsString()
  solutionId: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MegaMenuSolutionSectionDto)
  sections: MegaMenuSolutionSectionDto[];

  @IsOptional()
  @ValidateNested()
  @Type(() => MegaMenuSolutionCtaDto)
  cta?: MegaMenuSolutionCtaDto;
}

export class UpdateMegaMenuDto {
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MegaMenuActivityDto)
  activities?: MegaMenuActivityDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => MegaMenuSolutionDto)
  solutions?: MegaMenuSolutionDto[];

  @IsOptional()
  @IsString()
  defaultSolutionId?: string | null;
}

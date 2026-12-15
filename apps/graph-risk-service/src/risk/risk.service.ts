import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hashFingerprint } from '../common/fingerprint-hash.js';
import { isConstraintError } from '../neo4j/neo4j.service.js';
import { CreateAssessmentDto } from './dto/create-assessment.dto.js';
import { RiskRepository, StoredAssessment } from './risk.repository.js';

export type AssessmentResult = StoredAssessment;

@Injectable()
export class RiskService {
  constructor(private readonly repository: RiskRepository) {}

  async assess(dto: CreateAssessmentDto): Promise<AssessmentResult> {
    // Idempotent theo claimId: S1 retry worker có thể gửi lại cùng claim.
    // Đã chấm rồi thì trả kết quả cũ, không chấm lại (đồ thị đã đổi,
    // chấm lại có thể ra kết quả khác).
    const existing = await this.repository.findAssessment(dto.claimId);
    if (existing) {
      return this.reuse(existing, dto);
    }

    try {
      return await this.repository.evaluateAndSave({
        claimId: dto.claimId,
        userId: dto.userId,
        campaignId: dto.campaignId,
        // Chỉ lưu bản băm, không lưu dấu vân tay / IP gốc.
        deviceKey: dto.visitorId ? hashFingerprint(dto.visitorId) : null,
        ipKey: dto.ip ? hashFingerprint(dto.ip) : null,
      });
    } catch (error) {
      // Hai request cùng claimId chạy song song: request sau vấp khóa
      // duy nhất Assessment.claimId → đọc lại kết quả request trước đã ghi.
      if (isConstraintError(error)) {
        const saved = await this.repository.findAssessment(dto.claimId);
        if (saved) {
          return this.reuse(saved, dto);
        }
      }
      throw error;
    }
  }

  async getAssessment(claimId: string): Promise<AssessmentResult> {
    const assessment = await this.repository.findAssessment(claimId);
    if (!assessment) {
      throw new NotFoundException({
        code: 'ASSESSMENT_NOT_FOUND',
        message: 'Không tìm thấy kết quả chấm cho claim này',
      });
    }
    return assessment;
  }

  private reuse(
    existing: StoredAssessment,
    dto: CreateAssessmentDto,
  ): AssessmentResult {
    // Cùng claimId mà khác user/campaign: người gọi gửi sai dữ liệu.
    if (
      existing.userId !== dto.userId ||
      existing.campaignId !== dto.campaignId
    ) {
      throw new ConflictException({
        code: 'ASSESSMENT_CONFLICT',
        message: 'claimId này đã được chấm cho user hoặc campaign khác',
      });
    }
    return existing;
  }
}

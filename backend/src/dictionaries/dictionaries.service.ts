import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface DictionaryListItem {
  code: string;
  name: string;
  language: string;
  enabled: boolean;
}

@Injectable()
export class DictionariesService {
  constructor(private readonly prisma: PrismaService) {}

  async listDictionaries(): Promise<DictionaryListItem[]> {
    return this.prisma.dictionary.findMany({
      orderBy: {
        code: 'asc'
      },
      select: {
        code: true,
        name: true,
        language: true,
        enabled: true
      }
    });
  }
}

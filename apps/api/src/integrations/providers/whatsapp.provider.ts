import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';

@Injectable()
export class WhatsAppProvider {
  private readonly logger = new Logger(WhatsAppProvider.name);
  private readonly apiKey: string;
  private readonly phoneNumberId: string;
  private readonly baseUrl = 'https://graph.facebook.com/v18.0';

  constructor(private readonly configService: ConfigService) {
    this.apiKey = this.configService.get('WHATSAPP_API_KEY', '');
    this.phoneNumberId = this.configService.get('WHATSAPP_PHONE_NUMBER_ID', '');
  }

  async sendTemplateMessage(to: string, templateName: string, components: any[] = []) {
    try {
      const url = `${this.baseUrl}/${this.phoneNumberId}/messages`;
      const response = await axios.post(
        url,
        {
          messaging_product: 'whatsapp',
          to,
          type: 'template',
          template: { name: templateName, language: { code: 'en_US' }, components },
        },
        { headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' } },
      );

      return { success: true, messageId: response.data.messages[0]?.id };
    } catch (error: any) {
      this.logger.error(`WhatsApp send error: ${error.response?.data?.error?.message || error.message}`);
      throw new BadRequestException('Failed to send WhatsApp message');
    }
  }

  async sendTextMessage(to: string, text: string) {
    try {
      const url = `${this.baseUrl}/${this.phoneNumberId}/messages`;
      const response = await axios.post(
        url,
        {
          messaging_product: 'whatsapp',
          to,
          type: 'text',
          text: { body: text },
        },
        { headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' } },
      );

      return { success: true, messageId: response.data.messages[0]?.id };
    } catch (error: any) {
      this.logger.error(`WhatsApp send error: ${error.response?.data?.error?.message || error.message}`);
      throw new BadRequestException('Failed to send WhatsApp message');
    }
  }

  async validateConnection() {
    try {
      const url = `${this.baseUrl}/${this.phoneNumberId}`;
      await axios.get(url, { headers: { Authorization: `Bearer ${this.apiKey}` } });
      return { valid: true };
    } catch (error: any) {
      return { valid: false, error: error.response?.data?.error?.message || error.message };
    }
  }
}

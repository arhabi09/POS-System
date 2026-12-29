import type { MigrationInterface, QueryRunner } from 'typeorm';
export class CashierPrice1798563600000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`ALTER TABLE pricing.product_price_histories ALTER COLUMN changed_by DROP NOT NULL,
 ADD COLUMN changed_member uuid,
 ADD CONSTRAINT price_actor CHECK(num_nonnulls(changed_by,changed_member)=1),
 ADD FOREIGN KEY (tenant_id,changed_member) REFERENCES core.tenant_memberships(tenant_id,id);
 CREATE OR REPLACE FUNCTION audit.price_change() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE member uuid; item text;
 BEGIN
 IF NEW.changed_member IS NOT NULL THEN member:=NEW.changed_member; ELSE
 SELECT id INTO STRICT member FROM core.tenant_memberships WHERE tenant_id=NEW.tenant_id AND user_id=NEW.changed_by;
 END IF;
 SELECT sku INTO STRICT item FROM catalog.product_variants WHERE tenant_id=NEW.tenant_id AND id=NEW.variant_id;
 INSERT INTO audit.activity(tenant_id,actor,device,action,source,detail,reason,amount,prior,current_value)
 VALUES(NEW.tenant_id,member,coalesce(nullif(current_setting('app.audit_device',true),''),'Web'),'Harga',NEW.id,item,NEW.reason,(NEW.current_price->>'price')::numeric,NEW.previous,NEW.current_price);
 RETURN NEW;
 END $$;`);
  }
  async down(r: QueryRunner) {
    // NOT NULL menolak rollback yang akan menghilangkan identitas kasir lokal.
    await r.query(`ALTER TABLE pricing.product_price_histories ALTER COLUMN changed_by SET NOT NULL, DROP COLUMN changed_member;
 CREATE OR REPLACE FUNCTION audit.price_change() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE member uuid; item text;
 BEGIN
 SELECT id INTO STRICT member FROM core.tenant_memberships WHERE tenant_id=NEW.tenant_id AND user_id=NEW.changed_by;
 SELECT sku INTO STRICT item FROM catalog.product_variants WHERE tenant_id=NEW.tenant_id AND id=NEW.variant_id;
 INSERT INTO audit.activity(tenant_id,actor,device,action,source,detail,reason,amount,prior,current_value)
 VALUES(NEW.tenant_id,member,coalesce(nullif(current_setting('app.audit_device',true),''),'Web'),'Harga',NEW.id,item,NEW.reason,(NEW.current_price->>'price')::numeric,NEW.previous,NEW.current_price);
 RETURN NEW;
 END $$;`);
  }
}

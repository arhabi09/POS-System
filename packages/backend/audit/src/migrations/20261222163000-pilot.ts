import type { MigrationInterface, QueryRunner } from 'typeorm';
export class Pilot1798000000000 implements MigrationInterface {
  async up(r: QueryRunner) {
    await r.query(`
 CREATE TABLE audit.activity(tenant_id uuid,id uuid DEFAULT uuidv7(),at timestamptz NOT NULL DEFAULT clock_timestamp(),actor uuid NOT NULL,device text NOT NULL,action text NOT NULL,source uuid NOT NULL,detail text NOT NULL,reason text NOT NULL,amount numeric(19,4),outlet uuid,shift uuid,approver uuid,prior jsonb,current_value jsonb,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,action,source),FOREIGN KEY(tenant_id,actor) REFERENCES core.tenant_memberships);
 CREATE INDEX activity_time ON audit.activity(tenant_id,at DESC);
 CREATE INDEX activity_shift ON audit.activity(tenant_id,shift,actor,action);
 CREATE TABLE audit.rules(tenant_id uuid,id uuid DEFAULT uuidv7(),at timestamptz DEFAULT clock_timestamp(),actor uuid NOT NULL,threshold int NOT NULL CHECK(threshold BETWEEN 1 AND 10000),enabled boolean NOT NULL,PRIMARY KEY(tenant_id,id));
 CREATE TABLE audit.alerts(tenant_id uuid,id uuid,shift uuid,actor uuid,threshold int NOT NULL,PRIMARY KEY(tenant_id,id),UNIQUE(tenant_id,shift,actor),FOREIGN KEY(tenant_id,id) REFERENCES audit.activity);
 CREATE TABLE audit.reviews(tenant_id uuid,id uuid,actor uuid NOT NULL,at timestamptz DEFAULT clock_timestamp(),decision text CHECK(decision IN ('wajar','tindak lanjut')),note text NOT NULL,PRIMARY KEY(tenant_id,id),FOREIGN KEY(tenant_id,id) REFERENCES audit.alerts);
 `);
    for (const name of ['activity', 'rules', 'alerts', 'reviews']) {
      await r.query('SELECT shared_kernel.enable_tenant_rls($1::regclass)', ['audit.' + name]);
      await r.query('REVOKE UPDATE,DELETE ON audit.' + name + ' FROM pos_app');
    }
    await r.query(`
 CREATE FUNCTION audit.price_change() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE member uuid; item text;
 BEGIN
 SELECT id INTO STRICT member FROM core.tenant_memberships WHERE tenant_id=NEW.tenant_id AND user_id=NEW.changed_by;
 SELECT sku INTO STRICT item FROM catalog.product_variants WHERE tenant_id=NEW.tenant_id AND id=NEW.variant_id;
 INSERT INTO audit.activity(tenant_id,actor,device,action,source,detail,reason,amount,prior,current_value)
 VALUES(NEW.tenant_id,member,coalesce(nullif(current_setting('app.audit_device',true),''),'Web'),'Harga',NEW.id,item,NEW.reason,(NEW.current_price->>'price')::numeric,NEW.previous,NEW.current_price);
 RETURN NEW;
 END $$;
 CREATE TRIGGER audit_price AFTER INSERT ON pricing.product_price_histories FOR EACH ROW EXECUTE FUNCTION audit.price_change();
 CREATE FUNCTION audit.refund_change() RETURNS trigger LANGUAGE plpgsql AS $$
 DECLARE cap int; total int; log_id uuid;
 BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.shift_id::text||NEW.cashier::text,9));
 INSERT INTO audit.activity(tenant_id,actor,device,action,source,detail,reason,amount,outlet,shift,approver)
 SELECT NEW.tenant_id,NEW.cashier,r.name||' · '||s.device_id::text,'Refund',NEW.id,o.receipt,NEW.reason,NEW.amount,s.outlet_id,s.id,a.approved_by
 FROM sales.shifts s JOIN core.registers r ON r.tenant_id=s.tenant_id AND r.id=s.register_id
 JOIN sales.orders o ON o.tenant_id=s.tenant_id AND o.id=NEW.order_id
 JOIN sales.approvals a ON a.tenant_id=s.tenant_id AND a.id=NEW.approval
 WHERE s.tenant_id=NEW.tenant_id AND s.id=NEW.shift_id RETURNING id INTO STRICT log_id;
 SELECT CASE WHEN enabled THEN threshold ELSE -1 END INTO cap FROM audit.rules WHERE tenant_id=NEW.tenant_id ORDER BY at DESC,id DESC LIMIT 1;
 cap:=coalesce(cap,5);
 SELECT count(*) INTO total FROM sales.refunds WHERE tenant_id=NEW.tenant_id AND shift_id=NEW.shift_id AND cashier=NEW.cashier;
 IF cap>0 AND total>cap THEN
 INSERT INTO audit.alerts VALUES(NEW.tenant_id,log_id,NEW.shift_id,NEW.cashier,cap) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
 END $$;
 CREATE TRIGGER audit_refund AFTER INSERT ON sales.refunds FOR EACH ROW EXECUTE FUNCTION audit.refund_change();
 CREATE INDEX refunds_actor ON sales.refunds(tenant_id,shift_id,cashier);
 `);
  }
  async down(r: QueryRunner) {
    await r.query(
      `DROP TRIGGER audit_refund ON sales.refunds; DROP TRIGGER audit_price ON pricing.product_price_histories;DROP FUNCTION audit.refund_change(),audit.price_change(); DROP INDEX sales.refunds_actor;DROP TABLE audit.reviews,audit.alerts,audit.rules,audit.activity;`,
    );
  }
}

package id.posumkm.terminal

import android.app.PendingIntent
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.hardware.usb.*
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

@Suppress("MissingPermission")
internal class Thermal(private val ctx: Context) {
  private val usb get() = ctx.getSystemService(UsbManager::class.java)
  private val bluetooth get() = ctx.getSystemService(BluetoothManager::class.java)?.adapter
  private fun output(dev: UsbDevice): Pair<UsbInterface,UsbEndpoint>? {
    for(i in 0 until dev.interfaceCount){
      val port=dev.getInterface(i)
      if(port.interfaceClass !in listOf(7,255))continue
      for(j in 0 until port.endpointCount){
        val ep=port.getEndpoint(j)
        if(ep.direction==UsbConstants.USB_DIR_OUT && ep.type==UsbConstants.USB_ENDPOINT_XFER_BULK)return port to ep
      }
    }
    return null
  }
  private fun key(dev:UsbDevice)="usb:${dev.vendorId}:${dev.productId}:${dev.deviceName}"
  fun list(bt:Boolean):List<Map<String,String>> {
    if(bt)return bluetooth?.bondedDevices.orEmpty().map{mapOf("id" to "bt:${it.address}","name" to (it.name?:it.address))}
    return usb.deviceList.values.filter{output(it)!=null}.map{mapOf("id" to key(it),"name" to (it.productName?:it.deviceName))}
  }
  @Synchronized fun write(id:String,bytes:ByteArray){
    if(id.startsWith("bt:")){
      val device=bluetooth?.bondedDevices?.firstOrNull{"bt:${it.address}"==id}?:error("Bluetooth")
      val timer=Executors.newSingleThreadScheduledExecutor()
      try {
        device.createRfcommSocketToServiceRecord(UUID.fromString("00001101-0000-1000-8000-00805f9b34fb")).use { socket ->
          timer.schedule(Runnable{socket.close()},15,TimeUnit.SECONDS)
          socket.connect()
          socket.outputStream.write(bytes)
          socket.outputStream.flush()
        }
      } finally {timer.shutdownNow()}
      return
    }
    val dev=usb.deviceList.values.firstOrNull{key(it)==id}?:error("USB")
    if(!usb.hasPermission(dev)){
      usb.requestPermission(dev,PendingIntent.getBroadcast(ctx,0,Intent(ctx.packageName+".USB").setPackage(ctx.packageName),PendingIntent.FLAG_IMMUTABLE))
      error("USB permission")
    }
    val (port,ep)=requireNotNull(output(dev))
    val conn=requireNotNull(usb.openDevice(dev))
    try {
      check(conn.claimInterface(port,true))
      var n=0
      while(n<bytes.size){
        val len=conn.bulkTransfer(ep,bytes,n,minOf(4096,bytes.size-n),5000)
        check(len>0)
        n+=len
      }
    }finally{conn.releaseInterface(port);conn.close()}
  }
}

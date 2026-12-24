import Metal; import Foundation
let a=CommandLine.arguments // scene out w h spp variant [p0 p1 p2] [defs]
let dir=URL(fileURLWithPath:a[0]).deletingLastPathComponent().path
func rd(_ f:String)->String{ try! String(contentsOfFile:dir+"/"+f,encoding:.utf8) }
let env=ProcessInfo.processInfo.environment
let src=rd("common.metal")+(env["DEFS"] ?? "").replacingOccurrences(of:";",with:"\n")+"\n"+rd("scenes/\(a[1]).metal").replacingOccurrences(of:"//INCLUDE",with:"#ifndef LAMP\n#define LAMP 0.\n#endif\n#ifndef TAIL\n#define TAIL 0.\n#endif\n#ifndef PSEED\n#define PSEED 0.\n#endif\n"+rd("carbody.h"))+rd("trace.metal")
let dev=MTLCreateSystemDefaultDevice()!; let opt=MTLCompileOptions(); opt.mathMode = .fast
let lib:MTLLibrary; do{ lib=try dev.makeLibrary(source:src,options:opt) }catch{ print("ERR \(a[1])",error); exit(1) }
let pso=try! dev.makeComputePipelineState(function:lib.makeFunction(name:"trace")!)
let w=Int(a[3])!,h=Int(a[4])!,spp=Int(a[5])!; let v=Float(a[6])!
struct U{ var w:UInt32,h:UInt32,frame:UInt32,seed:UInt32; var v:Float,p0:Float,p1:Float,p2:Float; var ox:UInt32,oy:UInt32,fw:UInt32,fh:UInt32 }
let crop=(env["CROP"] ?? "0,0,\(w),\(h)").split(separator:",").map{Int($0)!}
func p(_ i:Int)->Float{ a.count>i ? Float(a[i])! : 0 }
let buf=dev.makeBuffer(length:w*h*16,options:.storageModeShared)!; memset(buf.contents(),0,w*h*16)
let q=dev.makeCommandQueue()!; let strip=max(32,min(h,Int(env["STRIP"] ?? "200")!)); let t0=Date(); nonisolated(unsafe) var bad=0
let sem=DispatchSemaphore(value:2)
for f in 0..<spp { var y=0; while y<h { sem.wait(); let cb=q.makeCommandBuffer()!; let e=cb.makeComputeCommandEncoder()!; e.setComputePipelineState(pso); e.setBuffer(buf,offset:0,index:0); var u=U(w:UInt32(w),h:UInt32(h),frame:UInt32(f),seed:UInt32(y),v:v,p0:p(7),p1:p(8),p2:p(9),ox:UInt32(crop[0]),oy:UInt32(crop[1]),fw:UInt32(crop[2]),fh:UInt32(crop[3])); e.setBytes(&u,length:MemoryLayout<U>.size,index:1); e.dispatchThreads(MTLSize(width:w,height:min(strip,h-y),depth:1),threadsPerThreadgroup:MTLSize(width:8,height:8,depth:1)); e.endEncoding(); cb.addCompletedHandler{ c in if c.error != nil { bad += 1 }; sem.signal() }; cb.commit(); y+=strip } }
let cb=q.makeCommandBuffer()!; cb.commit(); cb.waitUntilCompleted(); for _ in 0..<2 { sem.wait() }; for _ in 0..<2 { sem.signal() }
let ptr=buf.contents().bindMemory(to:Float.self,capacity:w*h*4); for i in 0..<w*h*4 { ptr[i]/=Float(spp) }
try! Data(bytes:ptr,count:w*h*16).write(to:URL(fileURLWithPath:a[2])); if bad>0 { print("FAILED strips",a[1],bad); exit(2) }; print(a[1],String(format:"%.1fs",Date().timeIntervalSince(t0)))
